import "server-only";
import { z } from "zod";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, cifrarCentavos, decifrar, decifrarCentavos, hmac } from "@/lib/crypto";
import { chavesDeduplicacao } from "@/lib/parse/hash";
import { ehMovimentoInvestimento, normalizarDescricao } from "@/lib/parse/normalize";
import { categorizarPorRegras, regrasEmUso } from "@/lib/regras";
import { categorizarComIA, type ResultadoIA } from "@/lib/categorize";
import { contarDuplicados } from "@/lib/duplicados-db";
import { nomeParaComparar } from "@/lib/duplicados";
import { casarEntreFontes, DIAS_MESMO_NOME, diasAntes, type LinhaExistente } from "@/lib/pluggy-mapa";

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
 * Entrada do pipeline por dentro do servidor: o import do navegador (csv/ofx) ou o sync (pluggy).
 * O sync informa o mês de cada linha (cada compra do cartão pode cair numa fatura diferente).
 */
export type EntradaPipeline = Omit<EntradaImportacao, "formato" | "transacoes"> & {
  formato: "csv" | "ofx" | "pluggy";
  /** Conta do app (o sync sabe qual é); sem ela, a do tipo no Nubank (o arquivo é sempre do Nubank). */
  contaId?: number;
  transacoes: (EntradaImportacao["transacoes"][number] & { mesReferencia?: string; entreContas?: boolean })[];
};

/**
 * Mês em que a transação conta nos totais: no cartão com vencimento conhecido, o mês do vencimento
 * (quando o dinheiro sai da conta); nos outros casos, o mês da própria data.
 */
export function mesDeReferencia(e: Pick<EntradaPipeline, "tipo" | "vencimento">, data: string): string {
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

/** Conta do Nubank do tipo pedido (o leitor de arquivos só entende o Nubank). */
async function contaDoTipo(sql: postgres.Sql, tipo: "cartao" | "conta"): Promise<number> {
  const [c] = await sql<{ id: number }[]>`
    select id from contas where tipo = ${tipo} and nome <> 'Dinheiro'
     order by (banco = 'Nubank') desc nulls last, id limit 1`;
  if (!c) throw new Error(`Conta do tipo ${tipo} não encontrada.`);
  return c.id;
}

/** Categoria dos movimentos de investimento (aplicação/resgate): "Investimentos/Reserva", se existir. */
async function categoriaInvestimentos(sql: postgres.Sql): Promise<number | null> {
  const [c] = await sql<{ id: number }[]>`select id from categorias where nome = 'Investimentos/Reserva' limit 1`;
  return c?.id ?? null;
}

/**
 * Linhas da mesma conta que vieram da OUTRA fonte (arquivo ↔ sync) perto das datas novas.
 * É o que permite usar o import manual e o sync juntos sem duplicar.
 */
async function linhasDaOutraFonte(sql: postgres.Sql, e: EntradaPipeline, contaId: number): Promise<LinhaExistente[]> {
  if (e.transacoes.length === 0) return [];
  const datas = e.transacoes.map((t) => t.data).sort();
  const ini = diasAntes(datas[0], DIAS_MESMO_NOME);
  const fim = diasAntes(datas[datas.length - 1], -DIAS_MESMO_NOME);
  const doSync = e.formato !== "pluggy"; // arquivo procura no que veio do sync; o sync, no que veio de arquivo
  const r = await sql<{ id: number; data: string; valor_cifrado: string; descricao_original_cifrada: string }[]>`
    select t.id, to_char(t.data, 'YYYY-MM-DD') as data, t.valor_cifrado, t.descricao_original_cifrada
      from transacoes t join importacoes i on i.id = t.importacao_id
     where t.conta_id = ${contaId} and t.data between ${ini} and ${fim}
       and (i.formato = 'pluggy') = ${doSync}`;
  return r.map((x) => ({
    id: x.id,
    data: x.data,
    valorCentavos: decifrarCentavos(x.valor_cifrado, CTX.valor),
    nome: nomeParaComparar(decifrar(x.descricao_original_cifrada, CTX.descricaoOriginal)),
  }));
}

/**
 * Linhas do sync que já existem (mesmo id no banco) mas com outro valor agora: o banco corrigiu
 * (ex.: compra em dólar que antes vinha na moeda da compra). Índice da nova → id e valor gravados.
 */
async function valoresMudados(sql: postgres.Sql, e: EntradaPipeline, hashes: string[]): Promise<Map<number, number>> {
  if (e.formato !== "pluggy") return new Map();
  const r = await sql<{ id: number; hash: string; valor_cifrado: string }[]>`
    select id, hash, valor_cifrado from transacoes where hash = any(${hashes})`;
  const porHash = new Map(r.map((x) => [x.hash, x]));
  const mudou = new Map<number, number>();
  e.transacoes.forEach((t, i) => {
    const x = porHash.get(hashes[i]);
    if (x && decifrarCentavos(x.valor_cifrado, CTX.valor) !== t.valorCentavos) mudou.set(i, x.id);
  });
  return mudou;
}

async function calcular(sql: postgres.Sql, e: EntradaPipeline, gravarRegras: boolean) {
  const contaId = e.contaId ?? (await contaDoTipo(sql, e.tipo));
  const investimentos = await categoriaInvestimentos(sql);
  const hashes = chavesDeduplicacao(e.transacoes, contaId).map((k) => hmac(k, CTX.hash));
  // Já existe = está em transacoes ou é uma cópia que você apagou ao conferir duplicados (não volta).
  const existentes = new Set(
    (
      await sql<{ hash: string }[]>`
        select hash from transacoes where hash = any(${hashes})
        union select hash from transacoes_apagadas where hash = any(${hashes})`
    ).map((r) => r.hash),
  );
  // Sem o mesmo hash, mas já trazida pela outra fonte (mesmo valor, data a até 1 dia; mesmo nome, até 5): também "existe".
  // Linhas do sync com o valor corrigido pelo banco entram de novo no casamento (antes não casavam por causa do valor).
  const mudados = await valoresMudados(sql, e, hashes);
  const semHash = e.transacoes.map((t, i) => ({ t, i })).filter(({ i }) => !existentes.has(hashes[i]) || mudados.has(i));
  const casadas = casarEntreFontes(
    semHash.map(({ t }) => ({ ...t, nome: nomeParaComparar(t.descricaoOriginal) })),
    await linhasDaOutraFonte(sql, e, contaId),
  );
  const daOutraFonte = new Map([...casadas].map(([k, id]) => [semHash[k].i, id]));
  const regras = await regrasEmUso(sql, gravarRegras);

  const linhas: (LinhaPrevia & { hash: string; descricao: string; idDaOutraFonte: number | null; idGravado: number | null })[] = e.transacoes.map((t, indice) => {
    const descricao = normalizarDescricao(t.descricaoOriginal);
    const investimento = t.ignorarNoTotal && ehMovimentoInvestimento(t.descricaoOriginal);
    const categoriaId = investimento ? investimentos : t.ignorarNoTotal ? null : categorizarPorRegras(descricao, regras);
    const situacao: Situacao = existentes.has(hashes[indice]) || daOutraFonte.has(indice)
      ? "existe"
      : categoriaId === null && !t.ignorarNoTotal
        ? "revisar"
        : "novo";
    return {
      indice,
      situacao,
      categoriaId,
      ignorarNoTotal: t.ignorarNoTotal,
      hash: hashes[indice],
      descricao,
      idDaOutraFonte: daOutraFonte.get(indice) ?? null,
      idGravado: mudados.get(indice) ?? null, // já gravada pelo sync, com o valor antigo
    };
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
  /** Grupos de possíveis duplicados esperando conferência (em todo o banco). */
  duplicados: number;
};

/**
 * POST /api/importar: salva só as novas, cifradas, numa transação só.
 * Depois (fora da transação), pede à IA a categoria do que as regras não pegaram:
 * se a IA falhar, a importação já está salva e os gastos ficam "sem categoria".
 */
export async function importar(e: EntradaPipeline): Promise<ResultadoImportacao> {
  const r = await gravarImportacao(e);
  const ia = r.inseridas > 0 ? await categorizarComIA({ importacaoId: r.importacaoId }) : null;
  return { ...r, ia: ia && (ia.enviadas > 0 || ia.erro) ? ia : null, duplicados: await contarDuplicados() };
}

/** Grava numa transação já aberta (o sync usa a dele, com trava). */
export async function gravarImportacaoEm(sql: postgres.Sql, e: EntradaPipeline) {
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
    const mes = t.mesReferencia ?? mesDeReferencia(e, t.data);
    if (l.idGravado !== null) {
      if (l.idDaOutraFonte !== null) {
        // Com o valor certo, era a mesma compra do arquivo: a cópia do sync sai (a sua escolha de categoria vai junto)
        // e o id dela fica em transacoes_apagadas para não voltar.
        await sql`
          update transacoes d set categoria_id = s.categoria_id, origem_categoria = 'manual', precisa_revisao = false
            from transacoes s
           where d.id = ${l.idDaOutraFonte} and s.id = ${l.idGravado} and s.origem_categoria = 'manual'
             and s.categoria_id is not null and d.origem_categoria <> 'manual'`;
        await sql`insert into transacoes_apagadas (hash) values (${l.hash}) on conflict do nothing`;
        await sql`delete from transacoes where id = ${l.idGravado}`;
      } else {
        await sql`update transacoes set valor_cifrado = ${cifrarCentavos(t.valorCentavos, CTX.valor)} where id = ${l.idGravado}`;
      }
      continue;
    }
    if (l.idDaOutraFonte !== null) {
      // A mesma transferência veio por arquivo (sem CPF): o sync, que sabe que é entre contas suas, marca a linha.
      if (t.entreContas) {
        await sql`update transacoes set ignorar_no_total = true, entre_contas = true, precisa_revisao = false where id = ${l.idDaOutraFonte} and not entre_contas`;
      }
      // Já veio pela outra fonte: fica a que existe. A fatura (arquivo com vencimento) acerta o mês dela.
      if (e.formato !== "pluggy" && e.tipo === "cartao" && e.vencimento) {
        const r = await sql`update transacoes set mes_referencia = ${mes} where id = ${l.idDaOutraFonte} and mes_referencia <> ${mes}`;
        mesCorrigido += r.count;
      }
      continue;
    }
    if (l.situacao === "existe") {
      // Reimportar a fatura com o vencimento conhecido corrige o mês das linhas que já existiam.
      if (e.tipo === "cartao" && (e.vencimento || t.mesReferencia)) {
        const r = await sql`update transacoes set mes_referencia = ${mes} where hash = ${l.hash} and mes_referencia <> ${mes}`;
        mesCorrigido += r.count;
      }
      // Linha que hoje fica fora dos totais (pagamento de fatura, investimento) mas entrou antes como gasto/renda:
      // corrige sem mexer na categoria que você já escolheu.
      if (t.entreContas) {
        await sql`update transacoes set ignorar_no_total = true, entre_contas = true, precisa_revisao = false where hash = ${l.hash} and not entre_contas`;
      }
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
         origem_categoria, precisa_revisao, ignorar_no_total, importacao_id, hash, mes_referencia, entre_contas)
      values
        (${t.data}, ${cifrar(t.descricaoOriginal, CTX.descricaoOriginal)}, ${cifrar(l.descricao, CTX.descricao)},
         ${cifrarCentavos(t.valorCentavos, CTX.valor)}, ${contaId}, ${l.categoriaId},
         'regra', ${l.situacao === "revisar"}, ${t.ignorarNoTotal}, ${imp.id}, ${l.hash}, ${mes}, ${t.entreContas ?? false})
      on conflict (hash) do nothing`;
    inseridas += r.count;
  }

  await sql`update importacoes set linhas_novas = ${inseridas} where id = ${imp.id}`;
  return { importacaoId: imp.id, inseridas, existiam: e.transacoes.length - inseridas, mesCorrigido, foraDoTotal };
}

function gravarImportacao(e: EntradaPipeline) {
  return db().begin((tx) => gravarImportacaoEm(tx as unknown as postgres.Sql, e));
}
