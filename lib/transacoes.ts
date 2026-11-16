import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  cifrar,
  cifrarCentavos,
  decifrar,
  decifrarCentavos,
  hmac,
} from "@/lib/crypto";
import { normalizarDescricao } from "@/lib/parse/normalize";
import { normalizarPadrao } from "@/lib/padrao";
import { agruparPendentes, type GrupoPendente } from "@/lib/lote";
import { categorizarPorRegras, salvarRegra } from "@/lib/regras";
import { listarFixos, marcadoComoFixo } from "@/lib/fixos";
import type postgres from "postgres";

export type Transacao = {
  id: number;
  data: string;
  /** Mês em que conta nos totais (AAAA-MM): no cartão, o mês do vencimento da fatura. */
  mes: string;
  descricaoOriginal: string;
  descricao: string;
  valorCentavos: number;
  contaId: number;
  contaNome: string;
  contaTipo: "cartao" | "conta";
  /** "Nubank", "Itaú"… (null: Dinheiro). */
  contaBanco: string | null;
  /** Transferência entre contas suas (fora dos totais). */
  entreContas: boolean;
  categoriaId: number | null;
  categoriaNome: string | null;
  categoriaCor: string | null;
  categoriaTipo: "fixo" | "variavel" | "receita" | null;
  precisaRevisao: boolean;
  ignorarNoTotal: boolean;
  origem: "regra" | "ia" | "manual";
  /** Palpite da IA: confiança (0–1) e até 2 categorias alternativas. */
  confiancaIA: number | null;
  alternativasIA: number[];
  /** Marcado como fixo pela descrição (lib/fixos.ts). Conta como fixo também se a categoria for fixa. */
  marcadoFixo: boolean;
};

export type Categoria = {
  id: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel" | "receita";
};
export type Conta = { id: number; nome: string; tipo: "cartao" | "conta"; banco: string | null };

export type ResumoFiltro = {
  quantidadeGastos: number;
  totalGastosCentavos: number; // positivo: quanto saiu
  porCategoria: {
    categoriaId: number | null;
    nome: string;
    cor: string;
    centavos: number;
  }[];
  maiorGasto: { descricao: string; centavos: number } | null;
};

const CTX = {
  descricaoOriginal: "transacoes.descricao_original",
  descricao: "transacoes.descricao",
  valor: "transacoes.valor",
  hash: "transacoes.hash",
} as const;

export const filtroTransacoes = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  categoria: z
    .union([z.literal("sem"), z.coerce.number().int().positive()])
    .optional(),
  busca: z.string().trim().max(100).optional(),
});
export type FiltroTransacoes = z.infer<typeof filtroTransacoes>;

export const novaTransacao = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  descricao: z.string().trim().min(1).max(200),
  valorCentavos: z
    .number()
    .int()
    .refine((v) => v !== 0, "Valor não pode ser zero")
    .pipe(z.number().min(-1_000_000_000).max(1_000_000_000)),
  categoriaId: z.number().int().positive().nullable(),
  contaId: z.number().int().positive(),
});
export type NovaTransacao = z.infer<typeof novaTransacao>;

export async function listarCategorias(): Promise<Categoria[]> {
  return db()<
    Categoria[]
  >`select id, nome, cor, tipo from categorias order by ordem, nome`;
}

export async function listarContas(): Promise<Conta[]> {
  return db()<Conta[]>`select id, nome, tipo, banco from contas order by id`;
}

/** Meses com transações, do mais recente para o mais antigo (AAAA-MM). */
export async function mesesComDados(): Promise<string[]> {
  const r = await db()<{ mes: string }[]>`
    select distinct mes_referencia as mes from transacoes order by mes desc`;
  return r.map((x) => x.mes);
}

/** Transações do mês (de referência), decifradas no servidor. Busca e filtro rodam aqui (o banco só vê texto cifrado). */
export async function listarTransacoes(
  f: FiltroTransacoes,
): Promise<Transacao[]> {
  return aplicarFiltro(await listarMeses(f.mes, f.mes), f);
}

/** Meses de referência de `mesInicio` a `mesFim` (AAAA-MM), decifradas. */
export async function listarMeses(
  mesInicio: string,
  mesFim: string,
): Promise<Transacao[]> {
  const fixos = await listarFixos();
  const linhas = await db()<
    {
      id: number;
      data: string;
      mes_referencia: string;
      descricao_original_cifrada: string;
      descricao_cifrada: string;
      valor_cifrado: string;
      conta_id: number;
      conta_nome: string;
      conta_tipo: "cartao" | "conta";
      conta_banco: string | null;
      entre_contas: boolean;
      categoria_id: number | null;
      categoria_nome: string | null;
      categoria_cor: string | null;
      categoria_tipo: "fixo" | "variavel" | "receita" | null;
      precisa_revisao: boolean;
      ignorar_no_total: boolean;
      origem_categoria: "regra" | "ia" | "manual";
      confianca_ia: number | null;
      alternativas_ia: number[] | null;
    }[]
  >`
    select t.id, to_char(t.data, 'YYYY-MM-DD') as data, t.mes_referencia, t.descricao_original_cifrada, t.descricao_cifrada, t.valor_cifrado,
           t.conta_id, c.nome as conta_nome, c.tipo as conta_tipo, c.banco as conta_banco, t.entre_contas,
           t.categoria_id, k.nome as categoria_nome, k.cor as categoria_cor, k.tipo as categoria_tipo,
           t.precisa_revisao, t.ignorar_no_total, t.origem_categoria, t.confianca_ia, t.alternativas_ia
      from transacoes t
      join contas c on c.id = t.conta_id
      left join categorias k on k.id = t.categoria_id
     where t.mes_referencia between ${mesInicio} and ${mesFim}
     order by t.data desc, t.id desc`;

  return linhas.map((l) => {
    const descricao = decifrar(l.descricao_cifrada, CTX.descricao);
    return {
      id: l.id,
      data: l.data,
      mes: l.mes_referencia,
      descricaoOriginal: decifrar(
        l.descricao_original_cifrada,
        CTX.descricaoOriginal,
      ),
      descricao,
      marcadoFixo: marcadoComoFixo(descricao, fixos),
      valorCentavos: decifrarCentavos(l.valor_cifrado, CTX.valor),
      contaId: l.conta_id,
      contaNome: l.conta_nome,
      contaTipo: l.conta_tipo,
      contaBanco: l.conta_banco,
      entreContas: l.entre_contas,
      categoriaId: l.categoria_id,
      categoriaNome: l.categoria_nome,
      categoriaCor: l.categoria_cor,
      categoriaTipo: l.categoria_tipo,
      precisaRevisao: l.precisa_revisao,
      ignorarNoTotal: l.ignorar_no_total,
      origem: l.origem_categoria,
      confiancaIA: l.confianca_ia,
      alternativasIA: l.alternativas_ia ?? [],
    };
  });
}

/** Filtro por categoria ("sem" = sem categoria) e busca na descrição. Roda no servidor, sobre dados decifrados. */
export function aplicarFiltro(
  lista: Transacao[],
  f: Pick<FiltroTransacoes, "categoria" | "busca">,
): Transacao[] {
  let r = lista;
  if (f.categoria === "sem")
    r = r.filter(
      (t) => (t.categoriaId === null || t.precisaRevisao) && !t.ignorarNoTotal,
    );
  else if (typeof f.categoria === "number")
    r = r.filter((t) => t.categoriaId === f.categoria);
  if (f.busca) {
    const b = normalizarDescricao(f.busca);
    if (b)
      r = r.filter(
        (t) =>
          t.descricao.includes(b) ||
          normalizarDescricao(t.descricaoOriginal).includes(b),
      );
  }
  return r;
}

const SEM_CATEGORIA = {
  nome: "Sem categoria",
  cor: "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--empty) 3px 6px)",
};

/** Totais do que está na tela. Só gastos (valor negativo) que contam no total. */
export function resumirFiltro(lista: Transacao[]): ResumoFiltro {
  const gastos = lista.filter((t) => t.valorCentavos < 0 && !t.ignorarNoTotal);
  const porCat = new Map<number | null, ResumoFiltro["porCategoria"][number]>();
  for (const t of gastos) {
    const atual = porCat.get(t.categoriaId) ?? {
      categoriaId: t.categoriaId,
      nome: t.categoriaNome ?? SEM_CATEGORIA.nome,
      cor: t.categoriaCor ?? SEM_CATEGORIA.cor,
      centavos: 0,
    };
    atual.centavos -= t.valorCentavos;
    porCat.set(t.categoriaId, atual);
  }
  const maior = gastos.reduce<Transacao | null>(
    (m, t) => (!m || t.valorCentavos < m.valorCentavos ? t : m),
    null,
  );
  return {
    quantidadeGastos: gastos.length,
    totalGastosCentavos: gastos.reduce((s, t) => s - t.valorCentavos, 0),
    porCategoria: [...porCat.values()].sort((a, b) => b.centavos - a.centavos),
    maiorGasto: maior
      ? { descricao: maior.descricaoOriginal, centavos: -maior.valorCentavos }
      : null,
  };
}

/** "+ Gasto" lançado na mão. */
export async function criarTransacao(
  n: NovaTransacao,
): Promise<{ id: number }> {
  const [r] = await db()<{ id: number }[]>`
    insert into transacoes
      (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, categoria_id, origem_categoria, hash, mes_referencia)
    values
      (${n.data}, ${cifrar(n.descricao, CTX.descricaoOriginal)}, ${cifrar(normalizarDescricao(n.descricao), CTX.descricao)},
       ${cifrarCentavos(n.valorCentavos, CTX.valor)}, ${n.contaId}, ${n.categoriaId}, 'manual',
       ${hmac(`manual|${randomUUID()}`, CTX.hash)}, ${n.data.slice(0, 7)})
    returning id`;
  return r;
}

export async function excluirTransacao(id: number): Promise<boolean> {
  const r = await db()`delete from transacoes where id = ${id}`;
  return r.count === 1;
}

export type ImportacaoResumo = {
  id: number;
  arquivo: string;
  criadoEm: string;
  contaTipo: "cartao" | "conta";
  linhasNovas: number;
};

export async function ultimasImportacoes(
  limite = 5,
): Promise<ImportacaoResumo[]> {
  const r = await db()<
    {
      id: number;
      arquivo_cifrado: string;
      criado_em: Date;
      tipo: "cartao" | "conta";
      linhas_novas: number;
    }[]
  >`
    select i.id, i.arquivo_cifrado, i.criado_em, c.tipo, i.linhas_novas
      from importacoes i join contas c on c.id = i.conta_id
     order by i.criado_em desc limit ${limite}`;
  return r.map((x) => ({
    id: x.id,
    arquivo: decifrar(x.arquivo_cifrado, "importacoes.arquivo"),
    criadoEm: x.criado_em.toISOString(),
    contaTipo: x.tipo,
    linhasNovas: x.linhas_novas,
  }));
}

export const trocaDeCategoria = z.object({
  categoriaId: z.number().int().positive().nullable(),
  /**
   * "Usar sempre para …". alcance:
   * - tudo (padrão): cria a regra e já categoriza os gastos que existem;
   * - proximos: só cria a regra (vale para as próximas importações/sincronizações);
   * - existentes: só categoriza os que existem, sem criar regra.
   * Nos que existem, só mexe em gasto sem categoria ou "para revisar": o que você escolheu na mão fica.
   */
  criarRegra: z
    .object({ padrao: z.string().trim().min(1).max(80), alcance: z.enum(["tudo", "proximos", "existentes"]).default("tudo") })
    .optional(),
});

export class PadraoInvalido extends Error {}

/** Gastos que existem hoje e que um trecho pegaria (sem categoria ou "para revisar", fora o próprio). */
async function pendentesQueCasam(sql: postgres.Sql, padrao: string, excluirId: number | null) {
  const pendentes = await sql<{ id: number; descricao_cifrada: string; mes_referencia: string }[]>`
    select id, descricao_cifrada, mes_referencia from transacoes
     where (categoria_id is null or precisa_revisao) and not ignorar_no_total and id <> ${excluirId ?? -1}`;
  const regra = [{ id: 0, padrao, categoriaId: 1 }];
  return pendentes.filter((p) => categorizarPorRegras(decifrar(p.descricao_cifrada, CTX.descricao), regra) !== null);
}

export type Alcance = { gastos: number; meses: number };

/** Prévia do "Usar sempre": quantos gastos sem categoria o trecho pegaria hoje, e em quantos meses. */
export async function previaDaRegra(padraoDigitado: string, excluirId: number | null): Promise<Alcance | null> {
  const padrao = normalizarPadrao(padraoDigitado);
  if (!padrao) return null;
  const casam = await pendentesQueCasam(db(), padrao, excluirId);
  return { gastos: casam.length, meses: new Set(casam.map((c) => c.mes_referencia)).size };
}

/** Troca a categoria de um gasto (vira "manual" e sai de "para revisar"); opcionalmente cria a regra. */
export async function trocarCategoria(
  id: number,
  t: z.input<typeof trocaDeCategoria>,
): Promise<{ encontrada: boolean; aplicadaEm: number; meses: number }> {
  const padrao = t.criarRegra ? normalizarPadrao(t.criarRegra.padrao) : null;
  if (t.criarRegra && !padrao) throw new PadraoInvalido();
  if (t.criarRegra && t.categoriaId === null) throw new PadraoInvalido();

  return db().begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    const r = await sql`
      update transacoes set categoria_id = ${t.categoriaId}, origem_categoria = 'manual', precisa_revisao = false, alternativas_ia = null
       where id = ${id}`;
    if (r.count === 0) return { encontrada: false, aplicadaEm: 0, meses: 0 };

    let aplicadaEm = 0;
    const meses = new Set<string>();
    if (padrao && t.categoriaId !== null && t.criarRegra) {
      const alcance = t.criarRegra.alcance ?? "tudo";
      if (alcance !== "existentes") await salvarRegra(padrao, t.categoriaId, sql);
      if (alcance !== "proximos") {
        for (const p of await pendentesQueCasam(sql, padrao, id)) {
          await sql`update transacoes set categoria_id = ${t.categoriaId}, origem_categoria = 'regra', precisa_revisao = false, alternativas_ia = null where id = ${p.id}`;
          aplicadaEm++;
          meses.add(p.mes_referencia);
        }
      }
    }
    return { encontrada: true, aplicadaEm, meses: meses.size };
  });
}

/** Gastos sem categoria ou "para revisar" de todos os meses, agrupados para categorizar em lote. */
export async function gruposPendentes(): Promise<GrupoPendente[]> {
  const r = await db()<{ descricao_original_cifrada: string; valor_cifrado: string; mes_referencia: string; categoria_id: number | null }[]>`
    select descricao_original_cifrada, valor_cifrado, mes_referencia, categoria_id from transacoes
     where (categoria_id is null or precisa_revisao) and not ignorar_no_total`;
  return agruparPendentes(
    r.map((l) => ({
      descricaoOriginal: decifrar(l.descricao_original_cifrada, CTX.descricaoOriginal),
      valorCentavos: decifrarCentavos(l.valor_cifrado, CTX.valor),
      mes: l.mes_referencia,
      categoriaId: l.categoria_id,
    })),
  );
}

/** Quantos gastos estão sem categoria ou "para revisar", em todos os meses (o botão "Categorizar em lote"). */
export async function totalPendentes(): Promise<number> {
  const [{ n }] = await db()<{ n: number }[]>`
    select count(*)::int as n from transacoes where (categoria_id is null or precisa_revisao) and not ignorar_no_total`;
  return n;
}

export const categorizacaoEmLote = z.object({
  padrao: z.string().trim().min(1).max(80),
  categoriaId: z.number().int().positive(),
});

/** Um grupo inteiro de uma vez: cria a regra (vale para os próximos) e categoriza os que existem. */
export async function categorizarGrupo(e: z.infer<typeof categorizacaoEmLote>): Promise<Alcance> {
  const padrao = normalizarPadrao(e.padrao);
  if (!padrao) throw new PadraoInvalido();
  return db().begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    await salvarRegra(padrao, e.categoriaId, sql);
    const meses = new Set<string>();
    const casam = await pendentesQueCasam(sql, padrao, null);
    for (const p of casam) {
      await sql`update transacoes set categoria_id = ${e.categoriaId}, origem_categoria = 'regra', precisa_revisao = false, alternativas_ia = null where id = ${p.id}`;
      meses.add(p.mes_referencia);
    }
    return { gastos: casam.length, meses: meses.size };
  });
}

/** Tudo, do mais antigo ao mais novo, para o CSV. */
export async function todasAsTransacoes(): Promise<Transacao[]> {
  return listarMeses("0001-01", "9999-12");
}
