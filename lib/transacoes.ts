import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { cifrar, cifrarCentavos, decifrar, decifrarCentavos, hmac } from "@/lib/crypto";
import { normalizarDescricao } from "@/lib/parse/normalize";

export type Transacao = {
  id: number;
  data: string;
  descricaoOriginal: string;
  descricao: string;
  valorCentavos: number;
  contaId: number;
  contaNome: string;
  contaTipo: "cartao" | "conta";
  categoriaId: number | null;
  categoriaNome: string | null;
  categoriaCor: string | null;
  categoriaTipo: "fixo" | "variavel" | "receita" | null;
  precisaRevisao: boolean;
  ignorarNoTotal: boolean;
  origem: "regra" | "ia" | "manual";
};

export type Categoria = { id: number; nome: string; cor: string; tipo: "fixo" | "variavel" | "receita" };
export type Conta = { id: number; nome: string; tipo: "cartao" | "conta" };

export type ResumoFiltro = {
  quantidadeGastos: number;
  totalGastosCentavos: number; // positivo: quanto saiu
  porCategoria: { categoriaId: number | null; nome: string; cor: string; centavos: number }[];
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
  categoria: z.union([z.literal("sem"), z.coerce.number().int().positive()]).optional(),
  busca: z.string().trim().max(100).optional(),
});
export type FiltroTransacoes = z.infer<typeof filtroTransacoes>;

export const novaTransacao = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  descricao: z.string().trim().min(1).max(200),
  valorCentavos: z.number().int().refine((v) => v !== 0, "Valor não pode ser zero").pipe(z.number().min(-1_000_000_000).max(1_000_000_000)),
  categoriaId: z.number().int().positive().nullable(),
  contaId: z.number().int().positive(),
});
export type NovaTransacao = z.infer<typeof novaTransacao>;

export async function listarCategorias(): Promise<Categoria[]> {
  return db()<Categoria[]>`select id, nome, cor, tipo from categorias order by ordem, nome`;
}

export async function listarContas(): Promise<Conta[]> {
  return db()<Conta[]>`select id, nome, tipo from contas order by id`;
}

/** Meses com transações, do mais recente para o mais antigo (AAAA-MM). */
export async function mesesComDados(): Promise<string[]> {
  const r = await db()<{ mes: string }[]>`
    select distinct to_char(data, 'YYYY-MM') as mes from transacoes order by mes desc`;
  return r.map((x) => x.mes);
}

function limitesDoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(fim).padStart(2, "0")}` };
}

/** Transações do mês, decifradas no servidor. Busca e filtro rodam aqui (o banco só vê texto cifrado). */
export async function listarTransacoes(f: FiltroTransacoes): Promise<Transacao[]> {
  const { inicio, fim } = limitesDoMes(f.mes);
  return aplicarFiltro(await listarPeriodo(inicio, fim), f);
}

/** Do primeiro dia de `mesInicio` ao último dia de `mesFim` (AAAA-MM), decifradas. */
export async function listarMeses(mesInicio: string, mesFim: string): Promise<Transacao[]> {
  return listarPeriodo(limitesDoMes(mesInicio).inicio, limitesDoMes(mesFim).fim);
}

async function listarPeriodo(inicio: string, fim: string): Promise<Transacao[]> {
  const linhas = await db()<
    {
      id: number;
      data: string;
      descricao_original_cifrada: string;
      descricao_cifrada: string;
      valor_cifrado: string;
      conta_id: number;
      conta_nome: string;
      conta_tipo: "cartao" | "conta";
      categoria_id: number | null;
      categoria_nome: string | null;
      categoria_cor: string | null;
      categoria_tipo: "fixo" | "variavel" | "receita" | null;
      precisa_revisao: boolean;
      ignorar_no_total: boolean;
      origem_categoria: "regra" | "ia" | "manual";
    }[]
  >`
    select t.id, to_char(t.data, 'YYYY-MM-DD') as data, t.descricao_original_cifrada, t.descricao_cifrada, t.valor_cifrado,
           t.conta_id, c.nome as conta_nome, c.tipo as conta_tipo,
           t.categoria_id, k.nome as categoria_nome, k.cor as categoria_cor, k.tipo as categoria_tipo,
           t.precisa_revisao, t.ignorar_no_total, t.origem_categoria
      from transacoes t
      join contas c on c.id = t.conta_id
      left join categorias k on k.id = t.categoria_id
     where t.data between ${inicio} and ${fim}
     order by t.data desc, t.id desc`;

  return linhas.map((l) => ({
    id: l.id,
    data: l.data,
    descricaoOriginal: decifrar(l.descricao_original_cifrada, CTX.descricaoOriginal),
    descricao: decifrar(l.descricao_cifrada, CTX.descricao),
    valorCentavos: decifrarCentavos(l.valor_cifrado, CTX.valor),
    contaId: l.conta_id,
    contaNome: l.conta_nome,
    contaTipo: l.conta_tipo,
    categoriaId: l.categoria_id,
    categoriaNome: l.categoria_nome,
    categoriaCor: l.categoria_cor,
    categoriaTipo: l.categoria_tipo,
    precisaRevisao: l.precisa_revisao,
    ignorarNoTotal: l.ignorar_no_total,
    origem: l.origem_categoria,
  }));
}

/** Filtro por categoria ("sem" = sem categoria) e busca na descrição. Roda no servidor, sobre dados decifrados. */
export function aplicarFiltro(lista: Transacao[], f: Pick<FiltroTransacoes, "categoria" | "busca">): Transacao[] {
  let r = lista;
  if (f.categoria === "sem") r = r.filter((t) => t.categoriaId === null && !t.ignorarNoTotal);
  else if (typeof f.categoria === "number") r = r.filter((t) => t.categoriaId === f.categoria);
  if (f.busca) {
    const b = normalizarDescricao(f.busca);
    if (b) r = r.filter((t) => t.descricao.includes(b) || normalizarDescricao(t.descricaoOriginal).includes(b));
  }
  return r;
}

const SEM_CATEGORIA = { nome: "Sem categoria", cor: "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--empty) 3px 6px)" };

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
  const maior = gastos.reduce<Transacao | null>((m, t) => (!m || t.valorCentavos < m.valorCentavos ? t : m), null);
  return {
    quantidadeGastos: gastos.length,
    totalGastosCentavos: gastos.reduce((s, t) => s - t.valorCentavos, 0),
    porCategoria: [...porCat.values()].sort((a, b) => b.centavos - a.centavos),
    maiorGasto: maior ? { descricao: maior.descricaoOriginal, centavos: -maior.valorCentavos } : null,
  };
}

/** "+ Gasto" lançado na mão. */
export async function criarTransacao(n: NovaTransacao): Promise<{ id: number }> {
  const [r] = await db()<{ id: number }[]>`
    insert into transacoes
      (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, categoria_id, origem_categoria, hash)
    values
      (${n.data}, ${cifrar(n.descricao, CTX.descricaoOriginal)}, ${cifrar(normalizarDescricao(n.descricao), CTX.descricao)},
       ${cifrarCentavos(n.valorCentavos, CTX.valor)}, ${n.contaId}, ${n.categoriaId}, 'manual',
       ${hmac(`manual|${randomUUID()}`, CTX.hash)})
    returning id`;
  return r;
}

export async function excluirTransacao(id: number): Promise<boolean> {
  const r = await db()`delete from transacoes where id = ${id}`;
  return r.count === 1;
}

export type ImportacaoResumo = { id: number; arquivo: string; criadoEm: string; contaTipo: "cartao" | "conta"; linhasNovas: number };

export async function ultimasImportacoes(limite = 5): Promise<ImportacaoResumo[]> {
  const r = await db()<{ id: number; arquivo_cifrado: string; criado_em: Date; tipo: "cartao" | "conta"; linhas_novas: number }[]>`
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
