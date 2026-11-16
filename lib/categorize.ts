import "server-only";
import { db } from "@/lib/db";
import { decifrar, decifrarCentavos } from "@/lib/crypto";
import { ErroIA, gerarJson, iaLigada } from "@/lib/ai";
import { descricaoParaIA } from "@/lib/privacidade";
import {
  CONFIANCA_MINIMA,
  escolherExemplos,
  interpretarCategorizacao,
  LOTE,
  montarPedidoCategorizacao,
  VERSAO_PEDIDO,
  SCHEMA_CATEGORIZACAO,
  type CategoriaIA,
  type ExemploIA,
} from "@/lib/ia-categorizacao";

/** No máximo isto por vez (protege a cota grátis do Workers AI). */
const MAX_DESCRICOES = 200;
const CTX_DESCRICAO = "transacoes.descricao_original";

export type ResultadoIA = {
  enviadas: number; // descrições distintas mandadas para a IA
  categorizadas: number; // gastos com confiança ≥ 0,7
  paraRevisar: number; // gastos com palpite de confiança baixa
  naoEnviadas: number; // transferências entre pessoas (privacidade) ou sem descrição útil
  erro?: string; // a IA falhou: o resto do app segue normalmente
};

/**
 * Pede à IA a categoria dos gastos ainda sem categoria (de uma importação ou de um mês).
 * Só gastos (valor negativo), fora de pagamento de fatura/investimento, e nunca Pix entre pessoas.
 */
export async function categorizarComIA(alvo: { importacaoId: number } | { mes: string }): Promise<ResultadoIA> {
  const vazio: ResultadoIA = { enviadas: 0, categorizadas: 0, paraRevisar: 0, naoEnviadas: 0 };
  if (!iaLigada()) return { ...vazio, erro: "IA não configurada" };

  const sql = db();
  const filtro = "importacaoId" in alvo ? sql`t.importacao_id = ${alvo.importacaoId}` : sql`t.mes_referencia = ${alvo.mes}`;
  const pendentes = await sql<{ id: number; descricao_original_cifrada: string; valor_cifrado: string }[]>`
    select t.id, t.descricao_original_cifrada, t.valor_cifrado
      from transacoes t
     where ${filtro} and t.categoria_id is null and not t.ignorar_no_total`;

  // Agrupa por descrição (mesma loja = uma pergunta só) e aplica o filtro de privacidade.
  const porDescricao = new Map<string, number[]>();
  let naoEnviadas = 0;
  for (const p of pendentes) {
    if (decifrarCentavos(p.valor_cifrado, "transacoes.valor") >= 0) continue; // entrada/estorno: não é gasto
    const d = descricaoParaIA(decifrar(p.descricao_original_cifrada, CTX_DESCRICAO));
    if (!d) {
      naoEnviadas++;
      continue;
    }
    porDescricao.set(d, [...(porDescricao.get(d) ?? []), p.id]);
  }
  const descricoes = [...porDescricao.keys()].slice(0, MAX_DESCRICOES);
  if (descricoes.length === 0) return { ...vazio, naoEnviadas };

  const categorias = await sql<CategoriaIA[]>`select id, nome, tipo from categorias order by ordem, nome`;
  const candidatos = await exemplosDoUsuario();
  const resultado: ResultadoIA = { ...vazio, naoEnviadas };

  try {
    for (let i = 0; i < descricoes.length; i += LOTE) {
      const lote = descricoes.slice(i, i + LOTE);
      const exemplos = escolherExemplos(lote, candidatos);
      const bruto = await gerarJson(montarPedidoCategorizacao(lote, categorias, exemplos), SCHEMA_CATEGORIZACAO, { maxTokens: 2048 });
      resultado.enviadas += lote.length;
      for (const p of interpretarCategorizacao(bruto, lote.length, categorias)) {
        const ids = porDescricao.get(lote[p.indice]) ?? [];
        const revisar = p.confianca < CONFIANCA_MINIMA;
        // Só mexe se continua sem categoria (você pode ter escolhido enquanto a IA pensava).
        const r = await sql`
          update transacoes
             set categoria_id = ${p.categoriaId}, origem_categoria = 'ia', confianca_ia = ${p.confianca},
                 categoria_ia = ${p.categoriaId}, ia_versao = ${VERSAO_PEDIDO},
                 precisa_revisao = ${revisar}, alternativas_ia = ${revisar ? p.alternativas : null}
           where id = any(${ids}) and categoria_id is null`;
        if (revisar) resultado.paraRevisar += r.count;
        else resultado.categorizadas += r.count;
      }
    }
  } catch (e) {
    resultado.erro = e instanceof ErroIA ? e.message : "Falha inesperada na IA.";
    console.error("categorizarComIA:", e instanceof ErroIA ? e.motivo : e);
  }
  return resultado;
}

/**
 * Candidatos a exemplo (few-shot): lojas já categorizadas por você (primeiro) ou pelas regras, mais novas antes,
 * uma vez cada, respeitando a privacidade. Cada pedido escolhe as mais parecidas (escolherExemplos).
 */
async function exemplosDoUsuario(): Promise<ExemploIA[]> {
  const linhas = await db()<{ descricao_original_cifrada: string; nome: string }[]>`
    select t.descricao_original_cifrada, c.nome
      from transacoes t join categorias c on c.id = t.categoria_id
     where t.origem_categoria in ('manual', 'regra') and not t.precisa_revisao and not t.ignorar_no_total
     order by (t.origem_categoria = 'manual') desc, t.criado_em desc limit 1500`;
  const vistos = new Set<string>();
  const exemplos: ExemploIA[] = [];
  for (const l of linhas) {
    const d = descricaoParaIA(decifrar(l.descricao_original_cifrada, CTX_DESCRICAO));
    if (!d || vistos.has(d)) continue;
    vistos.add(d);
    exemplos.push({ descricao: d, categoria: l.nome });
    if (exemplos.length >= 300) break;
  }
  return exemplos;
}

export type Sugestao =
  | { ok: true; categoriaId: number; confianca: number; alternativas: number[] }
  | { ok: false; motivo: "desligada" | "privacidade" | "sem-resposta" | "nao-encontrada" | "erro"; mensagem: string };

/**
 * "Perguntar à IA" sobre UM gasto: devolve o palpite sem gravar nada (quem decide é você).
 * Respeita a mesma regra de privacidade: Pix/transferência para pessoas não vai para a IA.
 */
export async function sugerirParaTransacao(id: number): Promise<Sugestao> {
  if (!iaLigada()) return { ok: false, motivo: "desligada", mensagem: "IA não configurada." };
  const [t] = await db()<{ descricao_original_cifrada: string }[]>`select descricao_original_cifrada from transacoes where id = ${id}`;
  if (!t) return { ok: false, motivo: "nao-encontrada", mensagem: "Gasto não encontrado." };
  const d = descricaoParaIA(decifrar(t.descricao_original_cifrada, CTX_DESCRICAO));
  if (!d) return { ok: false, motivo: "privacidade", mensagem: "Pix e transferências para pessoas não vão para a IA." };

  const categorias = await db()<CategoriaIA[]>`select id, nome, tipo from categorias order by ordem, nome`;
  try {
    const bruto = await gerarJson(montarPedidoCategorizacao([d], categorias, escolherExemplos([d], await exemplosDoUsuario())), SCHEMA_CATEGORIZACAO, { maxTokens: 300 });
    const [p] = interpretarCategorizacao(bruto, 1, categorias);
    if (!p) return { ok: false, motivo: "sem-resposta", mensagem: "A IA não soube sugerir uma categoria." };
    return { ok: true, categoriaId: p.categoriaId, confianca: p.confianca, alternativas: p.alternativas };
  } catch (e) {
    return { ok: false, motivo: "erro", mensagem: e instanceof ErroIA ? e.message : "A IA falhou." };
  }
}

export type AcertoIA = { versao: number; palpites: number; aceitos: number };

/**
 * Quantos palpites da IA você manteve (por versão do pedido). Só conta o que já foi decidido:
 * palpite com certeza alta que ninguém trocou, ou palpite "para revisar" que você confirmou ou trocou.
 */
export async function acertoDaIA(): Promise<AcertoIA[]> {
  return db()<AcertoIA[]>`
    select ia_versao::int as versao, count(*)::int as palpites, count(*) filter (where categoria_id = categoria_ia)::int as aceitos
      from transacoes
     where categoria_ia is not null and ia_versao is not null and not precisa_revisao
     group by 1 order by 1`;
}
