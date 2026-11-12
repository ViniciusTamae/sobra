#!/usr/bin/env node
// Prepara o banco LOCAL (Supabase CLI): senha do usuário sobra_app e e-mails autorizados.
//   node scripts/db-local.mjs voce@email.com [outro@email.com]
// Imprime a DATABASE_URL local. Recusa rodar contra qualquer banco que não seja 127.0.0.1/localhost.
import { execSync } from "node:child_process";
import postgres from "postgres";

export const SENHA_LOCAL = "sobra_local"; // só vale no banco local de desenvolvimento/testes

const status = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const adminUrl = status.match(/^DB_URL="?([^"\n]+)"?$/m)?.[1];
if (!adminUrl || !/@(127\.0\.0\.1|localhost):/.test(adminUrl)) {
  console.error("Supabase local não encontrado (rode `npx supabase start`). Este script nunca roda fora do local.");
  process.exit(1);
}

const sql = postgres(adminUrl, { max: 1, onnotice: () => {} });
try {
  await sql.unsafe(`alter role sobra_app with login password '${SENHA_LOCAL}'`);
  for (const email of process.argv.slice(2)) {
    await sql`insert into public.emails_autorizados (email) values (${email.trim().toLowerCase()}) on conflict do nothing`;
  }
} finally {
  await sql.end();
}

const url = new URL(adminUrl);
url.username = "sobra_app";
url.password = SENHA_LOCAL;
console.log(url.toString());
