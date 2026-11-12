#!/usr/bin/env node
// Prepara o banco LOCAL (Supabase CLI). Nunca roda fora de 127.0.0.1/localhost.
//
//   node scripts/db-local.mjs voce@email.com          → banco do app (postgres): senha do sobra_app + e-mails autorizados
//   node scripts/db-local.mjs --teste a@x.com         → também recria do zero o banco de TESTES (sobra_teste)
//                                                       com a migration e o seed; os testes nunca tocam nos seus dados.
// Imprime a DATABASE_URL (do banco de testes quando --teste).
import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";

const SENHA_LOCAL = "sobra_local"; // só vale no banco local de desenvolvimento/testes
const BANCO_TESTE = "sobra_teste";

const args = process.argv.slice(2);
const teste = args.includes("--teste");
const emails = args.filter((a) => a !== "--teste").map((e) => e.trim().toLowerCase());

const status = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const adminUrl = status.match(/^DB_URL="?([^"\n]+)"?$/m)?.[1];
if (!adminUrl || !/@(127\.0\.0\.1|localhost):/.test(adminUrl)) {
  console.error("Supabase local não encontrado (rode `npx supabase start`). Este script nunca roda fora do local.");
  process.exit(1);
}

const comBanco = (url, banco, usuario, senha) => {
  const u = new URL(url);
  u.pathname = `/${banco}`;
  if (usuario) u.username = usuario;
  if (senha) u.password = senha;
  return u.toString();
};

async function autorizar(sql) {
  for (const email of emails) {
    await sql`insert into public.emails_autorizados (email) values (${email}) on conflict do nothing`;
  }
}

const principal = postgres(adminUrl, { max: 1, onnotice: () => {} });
try {
  await principal.unsafe(`alter role sobra_app with login password '${SENHA_LOCAL}'`);
  await autorizar(principal); // o gancho de cadastro do Supabase Auth consulta este banco

  if (teste) {
    await principal`select pg_terminate_backend(pid) from pg_stat_activity where datname = ${BANCO_TESTE} and pid <> pg_backend_pid()`;
    await principal.unsafe(`drop database if exists ${BANCO_TESTE}`);
    await principal.unsafe(`create database ${BANCO_TESTE}`);
    const t = postgres(comBanco(adminUrl, BANCO_TESTE), { max: 1, onnotice: () => {} });
    try {
      // Papéis do Supabase existem no cluster; o banco novo só precisa das tabelas, permissões e seed.
      const pasta = new URL("../supabase/migrations/", import.meta.url);
      for (const arq of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
        await t.unsafe(readFileSync(new URL(arq, pasta), "utf8"));
      }
      await t.unsafe(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8"));
      await autorizar(t);
    } finally {
      await t.end();
    }
  }
} finally {
  await principal.end();
}

const banco = teste ? BANCO_TESTE : new URL(adminUrl).pathname.slice(1);
console.log(comBanco(adminUrl, banco, "sobra_app", SENHA_LOCAL));
