import "server-only";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, decifrar, hmac } from "@/lib/crypto";
import { normalizarDescricao } from "@/lib/parse/normalize";
import { normalizarPadrao, sugerirPadrao } from "@/lib/padrao";
import { contemPadrao } from "@/lib/regras";

/**
 * Gastos fixos marcados pela descrição ("Gasto fixo" nos detalhes do gasto).
 * Vale para o gasto e para os iguais, inclusive os que ainda vão ser importados:
 * a marca é um padrão (como as regras) e é conferida na leitura, nunca copiada para as transações.
 */

export type Fixo = { id: number; padrao: string };

const CTX_PADRAO = "fixos.padrao";
const CTX_HASH = "fixos.padrao_hash";
const CTX_DESCRICAO = "transacoes.descricao";

/** O padrão que identifica "os iguais": a descrição sem prefixos genéricos (Pix: só o nome). */
export function padraoDoFixo(descricaoOriginal: string): string {
  return normalizarPadrao(sugerirPadrao(descricaoOriginal)) ?? normalizarDescricao(descricaoOriginal);
}

/** A descrição normalizada casa com alguma marca de fixo? */
export function marcadoComoFixo(descricaoNormalizada: string, fixos: Pick<Fixo, "padrao">[]): boolean {
  return fixos.some((f) => contemPadrao(descricaoNormalizada, f.padrao));
}

export async function listarFixos(sql: postgres.Sql = db()): Promise<Fixo[]> {
  const linhas = await sql<{ id: number; padrao_cifrado: string }[]>`select id, padrao_cifrado from fixos order by criado_em desc, id desc`;
  return linhas.map((l) => ({ id: l.id, padrao: decifrar(l.padrao_cifrado, CTX_PADRAO) }));
}

async function descricaoDe(id: number): Promise<{ original: string; normalizada: string } | null> {
  const [t] = await db()<{ descricao_original_cifrada: string; descricao_cifrada: string }[]>`
    select descricao_original_cifrada, descricao_cifrada from transacoes where id = ${id}`;
  if (!t) return null;
  return { original: decifrar(t.descricao_original_cifrada, "transacoes.descricao_original"), normalizada: decifrar(t.descricao_cifrada, CTX_DESCRICAO) };
}

/** Marca o gasto (e os iguais) como fixo. Devolve o padrão usado, ou null se o gasto não existe. */
export async function marcarFixo(transacaoId: number): Promise<string | null> {
  const d = await descricaoDe(transacaoId);
  if (!d) return null;
  const padrao = padraoDoFixo(d.original);
  await db()`
    insert into fixos (padrao_cifrado, padrao_hash) values (${cifrar(padrao, CTX_PADRAO)}, ${hmac(padrao, CTX_HASH)})
    on conflict (padrao_hash) do update set criado_em = now()`;
  return padrao;
}

/** Tira a marca de fixo do gasto: apaga toda marca que casa com ele (vale para os iguais). */
export async function desmarcarFixo(transacaoId: number): Promise<boolean> {
  const d = await descricaoDe(transacaoId);
  if (!d) return false;
  for (const f of await listarFixos()) {
    if (contemPadrao(d.normalizada, f.padrao)) await db()`delete from fixos where id = ${f.id}`;
  }
  return true;
}

export async function excluirFixo(id: number): Promise<boolean> {
  return (await db()`delete from fixos where id = ${id}`).count === 1;
}
