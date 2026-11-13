import "server-only";
import { z } from "zod";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, cifrarCentavos, hmac } from "@/lib/crypto";
import { chavesDeduplicacao } from "@/lib/parse/hash";
import { ehMovimentoInvestimento, normalizarDescricao } from "@/lib/parse/normalize";
import { categorizarPorRegras, regrasEmUso } from "@/lib/regras";
import { categorizarComIA, type ResultadoIA } from "@/lib/categorize";

/** O que o navegador manda depois de ler o arquivo. O servidor recalcula tudo; não confia em nada além dos dados. */
export const entradaImportacao = z.object({
  arquivo: z.string().trim().min(1).max(200),
  tipo: z.enum(["cartao", "conta"]),
  formato: z.enum(["csv", "ofx"]),
  faturaAberta: z.boolean().default(false),
  /** Vencimento da fatura (cartão). Define o mês em que os gastos contam. */
  vencimento: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/).optional(),
  transacoes: z
    .array(
      z.object({
        data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        descricaoOriginal: z.string().trim().min(1).max(300),
        valorCentavos: z.number().int().min(-1_000_000_000).max(1_000_000_000),
        idExterno: z.string().max(120).optional(),
        ignorarNoTotal: z.boolean(),
      }),
    )
    .min(1)
    .max(5000),
});
export type EntradaImportacao = z.infer<typeof entradaImportacao>;

/**
 * Mês em que a transação conta nos totais: no cartão com vencimento conhecido, o mês do vencimento
 * (quando o dinheiro sai da conta); nos outros casos, o mês da própria data.
 */
export function mesDeReferencia(e: Pick<EntradaImportacao, "tipo" | "vencimento">, data: string): string {
  return e.tipo === "cartao" && e.vencimento ? e.vencimento.slice(0, 7) : data.slice(0, 7);
}

export type Situacao = "novo" | "existe" | "revisar";
export type LinhaPrevia = {
  indice: number;
  situacao: Situacao;
  categoriaId: number | null;
  ignorarNoTotal: boolean;
};
export type Previa = {
  linhas: LinhaPrevia[];
  resumo: { novos: number; existem: number; revisar: number; aImportar: number; totalNovosCentavos: number };
};

const CTX = {
  arquivo: "importacoes.arquivo",
  descricaoOriginal: "transacoes.descricao_original",
  descricao: "transacoes.descricao",
  valor: "transacoes.valor",
  hash: "transacoes.hash",
} as const;

async function contaDoTipo(sql: postgres.Sql, tipo: "cartao" | "conta"): Promise<number> {
  const [c] = await sql<{ id: number }[]>`select id from contas where tipo = ${tipo} order by id limit 1`;
  if (!c) throw new Error(`Conta do tipo ${tipo} não encontrada.`);
  return c.id;
}

/** Categoria dos movimentos de investimento (aplicação/resgate): "Investimentos/Reserva", se existir. */
async function categoriaInvestimentos(sql: postgres.Sql): Promise<number | null> {
  const [c] = await sql<{ id: number }[]>`select id from categorias where nome = 'Investimentos/Reserva' limit 1`;
  return c?.id ?? null;
}

async function calcular(sql: postgres.Sql, e: EntradaImportacao, gravarRegras: boolean) {
  const contaId = await contaDoTipo(sql, e.tipo);
  const investimentos = await categoriaInvestimentos(sql);
  const hashes = chavesDeduplicacao(e.transacoes, contaId).map((k) => hmac(k, CTX.hash));
  const existentes = new Set(
    (await sql<{ hash: string }[]>`select hash from transacoes where hash = any(${hashes})`).map((r) => r.hash),
  );
  const regras = await regrasEmUso(sql, gravarRegras);

  const linhas: (LinhaPrevia & { hash: string; descricao: string })[] = e.transacoes.map((t, indice) => {
    const descricao = normalizarDescricao(t.descricaoOriginal);
    const investimento = t.ignorarNoTotal && ehMovimentoInvestimento(t.descricaoOriginal);
    const categoriaId = investimento ? investimentos : t.ignorarNoTotal ? null : categorizarPorRegras(descricao, regras);
    const situacao: Situacao = existentes.has(hashes[indice])
      ? "existe"
      : categoriaId === null && !t.ignorarNoTotal
        ? "revisar"
        : "novo";
    return { indice, situacao, categoriaId, ignorarNoTotal: t.ignorarNoTotal, hash: hashes[indice], descricao };
  });

  const novos = linhas.filter((l) => l.situacao === "novo").length;
  const revisar = linhas.filter((l) => l.situacao === "revisar").length;
  const totalNovosCentavos = linhas
    .filter((l) => l.situacao !== "existe" && !l.ignorarNoTotal && e.transacoes[l.indice].valorCentavos < 0)
    .reduce((s, l) => s - e.transacoes[l.indice].valorCentavos, 0);

  return {
    contaId,
    investimentos,
    linhas,
    resumo: { novos, existem: linhas.length - novos - revisar, revisar, aImportar: novos + revisar, totalNovosCentavos },
  };
}

/** POST /api/importar/previa: o que o arquivo vai mudar, sem salvar nada. */
export async function previaImportacao(e: EntradaImportacao): Promise<Previa> {
  const { linhas, resumo } = await calcular(db(), e, false);
  return {
    linhas: linhas.map(({ indice, situacao, categoriaId, ignorarNoTotal }) => ({ indice, situacao, categoriaId, ignorarNoTotal })),
    resumo,
  };
}

export type ResultadoImportacao = {
  importacaoId: number;
  inseridas: number;
  existiam: number;
  mesCorrigido: number;
  foraDoTotal: number;
  /** Palpites da IA para o que as regras não pegaram (null quando não havia nada para perguntar). */
  ia: ResultadoIA | null;
};

/**
 * POST /api/importar: salva só as novas, cifradas, numa transação só.
 * Depois (fora da transação), pede à IA a categoria do que as regras não pegaram:
 * se a IA falhar, a importação já está salva e os gastos ficam "sem categoria".
 */
export async function importar(e: EntradaImportacao): Promise<ResultadoImportacao> {
  const r = await gravarImportacao(e);
  const ia = r.inseridas > 0 ? await categorizarComIA({ importacaoId: r.importacaoId }) : null;
  return { ...r, ia: ia && (ia.enviadas > 0 || ia.erro) ? ia : null };
}

async function gravarImportacao(e: EntradaImportacao) {
  return db().begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    const { contaId, investimentos, linhas } = await calcular(sql, e, true);
    const datas = e.transacoes.map((t) => t.data).sort();

    const [imp] = await sql<{ id: number }[]>`
      insert into importacoes
        (arquivo_cifrado, conta_id, formato, linhas_lidas, linhas_novas, fatura_aberta, periodo_inicio, periodo_fim, vencimento)
      values (${cifrar(e.arquivo, CTX.arquivo)}, ${contaId}, ${e.formato}, ${e.transacoes.length}, 0, ${e.faturaAberta},
              ${datas[0]}, ${datas[datas.length - 1]}, ${e.vencimento ?? null})
      returning id`;

    let inseridas = 0;
    let mesCorrigido = 0;
    let foraDoTotal = 0;
    for (const l of linhas) {
      const t = e.transacoes[l.indice];
      const mes = mesDeReferencia(e, t.data);
      if (l.situacao === "existe") {
        // Reimportar a fatura com o vencimento conhecido corrige o mês das linhas que já existiam.
        if (e.tipo === "cartao" && e.vencimento) {
          const r = await sql`update transacoes set mes_referencia = ${mes} where hash = ${l.hash} and mes_referencia <> ${mes}`;
          mesCorrigido += r.count;
        }
        // Linha que hoje fica fora dos totais (pagamento de fatura, investimento) mas entrou antes como gasto/renda:
        // corrige sem mexer na categoria que você já escolheu.
        if (t.ignorarNoTotal) {
          const cat = ehMovimentoInvestimento(t.descricaoOriginal) ? investimentos : null;
          const r = await sql`
            update transacoes
               set ignorar_no_total = true, precisa_revisao = false, categoria_id = coalesce(categoria_id, ${cat})
             where hash = ${l.hash} and not ignorar_no_total`;
          foraDoTotal += r.count;
        }
        continue;
      }
      const r = await sql`
        insert into transacoes
          (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, categoria_id,
           origem_categoria, precisa_revisao, ignorar_no_total, importacao_id, hash, mes_referencia)
        values
          (${t.data}, ${cifrar(t.descricaoOriginal, CTX.descricaoOriginal)}, ${cifrar(l.descricao, CTX.descricao)},
           ${cifrarCentavos(t.valorCentavos, CTX.valor)}, ${contaId}, ${l.categoriaId},
           'regra', ${l.situacao === "revisar"}, ${t.ignorarNoTotal}, ${imp.id}, ${l.hash}, ${mes})
        on conflict (hash) do nothing`;
      inseridas += r.count;
    }

    await sql`update importacoes set linhas_novas = ${inseridas} where id = ${imp.id}`;
    return { importacaoId: imp.id, inseridas, existiam: e.transacoes.length - inseridas, mesCorrigido, foraDoTotal };
  });
}
