import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { cifrarCentavos, decifrarCentavos } from "@/lib/crypto";

const CTX_ORCAMENTO = "categorias.orcamento";

export type CategoriaCompleta = {
  id: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel" | "receita";
  ordem: number;
  orcamentoCentavos: number | null;
};

import { primeiraCorLivre } from "@/lib/cores";
export { CORES } from "@/lib/cores";

const cor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const nome = z.string().trim().min(2).max(40);
const orcamento = z.number().int().min(0).max(100_000_000_00).nullable();

/** Sem cor: o servidor escolhe a primeira cor livre da paleta. */
export const novaCategoria = z.object({ nome, cor: cor.optional(), tipo: z.enum(["fixo", "variavel", "receita"]) });
export const alteracaoCategoria = z
  .object({ nome: nome.optional(), cor: cor.optional(), tipo: z.enum(["fixo", "variavel", "receita"]).optional(), orcamentoCentavos: orcamento.optional() })
  .refine((o) => Object.keys(o).length > 0, "Nada para alterar");

export async function listarCategoriasCompletas(): Promise<CategoriaCompleta[]> {
  const r = await db()<{ id: number; nome: string; cor: string; tipo: CategoriaCompleta["tipo"]; ordem: number; orcamento_cifrado: string | null }[]>`
    select id, nome, cor, tipo, ordem, orcamento_cifrado from categorias order by ordem, nome`;
  return r.map(({ orcamento_cifrado, ...c }) => ({
    ...c,
    orcamentoCentavos: orcamento_cifrado ? decifrarCentavos(orcamento_cifrado, CTX_ORCAMENTO) : null,
  }));
}

export class NomeRepetido extends Error {}
/** Cada categoria tem uma cor só dela (índice único categorias_cor_unica). */
export class CorRepetida extends Error {}
export class SemCorLivre extends Error {}

/** Traduz violação de unicidade do Postgres para o erro do domínio. */
function traduzirDuplicado(e: unknown): never {
  const restricao = (e as { constraint_name?: string })?.constraint_name ?? "";
  if (restricao === "categorias_cor_unica") throw new CorRepetida();
  if (e instanceof Error && /duplicate key/.test(e.message)) throw new NomeRepetido();
  throw e;
}

export async function criarCategoria(n: z.infer<typeof novaCategoria>): Promise<{ id: number; cor: string }> {
  let corEscolhida = n.cor;
  if (!corEscolhida) {
    const usadas = (await db()<{ cor: string }[]>`select cor from categorias`).map((c) => c.cor);
    corEscolhida = primeiraCorLivre(usadas) ?? undefined;
    if (!corEscolhida) throw new SemCorLivre();
  }
  try {
    const [r] = await db()<{ id: number; cor: string }[]>`
      insert into categorias (nome, cor, tipo, ordem)
      values (${n.nome}, ${corEscolhida}, ${n.tipo}, (select coalesce(max(ordem), 0) from categorias where ordem < 99) + 1)
      returning id, cor`;
    return r;
  } catch (e) {
    traduzirDuplicado(e);
  }
}

export async function alterarCategoria(id: number, a: z.infer<typeof alteracaoCategoria>): Promise<boolean> {
  const sql = db();
  const atual = await sql`select 1 from categorias where id = ${id}`;
  if (atual.length === 0) return false;
  try {
    if (a.nome !== undefined) await sql`update categorias set nome = ${a.nome} where id = ${id}`;
    if (a.cor !== undefined) await sql`update categorias set cor = ${a.cor} where id = ${id}`;
    if (a.tipo !== undefined) await sql`update categorias set tipo = ${a.tipo} where id = ${id}`;
    if (a.orcamentoCentavos !== undefined) {
      const v = a.orcamentoCentavos === null || a.orcamentoCentavos === 0 ? null : cifrarCentavos(a.orcamentoCentavos, CTX_ORCAMENTO);
      await sql`update categorias set orcamento_cifrado = ${v} where id = ${id}`;
    }
  } catch (e) {
    traduzirDuplicado(e);
  }
  return true;
}
