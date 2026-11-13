import "server-only";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, decifrar } from "@/lib/crypto";

/** Tabela configuracoes: cada chave guardada cifrada, com o próprio contexto. */
const ctx = (chave: string) => `configuracoes.${chave}`;

export async function lerChave(chave: string): Promise<string | null> {
  const [l] = await db()<{ valor_cifrado: string | null }[]>`select valor_cifrado from configuracoes where chave = ${chave}`;
  return l?.valor_cifrado ? decifrar(l.valor_cifrado, ctx(chave)) : null;
}

export async function gravarChave(chave: string, valor: string, sql: postgres.Sql | postgres.TransactionSql = db()) {
  await sql`
    insert into configuracoes (chave, valor_cifrado) values (${chave}, ${cifrar(valor, ctx(chave))})
    on conflict (chave) do update set valor_cifrado = excluded.valor_cifrado`;
}
