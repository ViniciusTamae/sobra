import "server-only";
import postgres from "postgres";

/**
 * Conexão direta com o Postgres pelo usuário sobra_app (DATABASE_URL), só no servidor.
 * A API pública do Supabase não acessa nenhuma tabela do app (ver migration 0001).
 * `prepare: false` é exigido pelo pooler do Supabase em modo transação (produção, porta 6543).
 */

declare global {
  var __sobraDb: postgres.Sql | undefined;
}

export function db(): postgres.Sql {
  if (globalThis.__sobraDb) return globalThis.__sobraDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada.");

  const sql = postgres(url, {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    // Em produção a conexão é obrigatoriamente cifrada (TLS).
    ssl: /@(127\.0\.0\.1|localhost)[:/]/.test(url) ? false : "require",
  });
  globalThis.__sobraDb = sql;
  return sql;
}
