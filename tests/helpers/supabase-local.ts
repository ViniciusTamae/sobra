import { execSync } from "node:child_process";

export type LocalSupabase = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  mailpitUrl: string;
  /** Superusuário do banco local (só para preparar e inspecionar nos testes). */
  adminDbUrl: string;
};

let cache: LocalSupabase | undefined;

/** Lê URL e chaves do Supabase local (`supabase status -o env`). Recusa qualquer coisa que não seja localhost. */
export function localSupabase(): LocalSupabase {
  if (cache) return cache;
  const out = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const env: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  const url = env.API_URL;
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url) || !/@(127\.0\.0\.1|localhost):/.test(env.DB_URL ?? "")) {
    throw new Error("Supabase local não está rodando. Rode `npx supabase start`.");
  }
  cache = {
    url,
    anonKey: env.ANON_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY,
    mailpitUrl: env.MAILPIT_URL ?? env.INBUCKET_URL,
    adminDbUrl: env.DB_URL,
  };
  return cache;
}

/**
 * Recria do zero o banco de TESTES (sobra_teste) e autoriza os e-mails dados.
 * Chamado uma vez por rodada (global setup do Vitest e do Playwright). Nunca toca no banco do app.
 */
export function prepararBancoTeste(...emails: string[]): string {
  return execSync(`node scripts/db-local.mjs --teste ${emails.map((e) => JSON.stringify(e)).join(" ")}`, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function trocarBanco(url: string, banco: string, usuario?: string, senha?: string) {
  const u = new URL(url);
  u.pathname = `/${banco}`;
  if (usuario) u.username = usuario;
  if (senha) u.password = senha;
  return u.toString();
}

/** DATABASE_URL do app apontando para o banco de testes (sem efeitos colaterais). */
export const urlAppTeste = () => trocarBanco(localSupabase().adminDbUrl, "sobra_teste", "sobra_app", "sobra_local");
/** Superusuário no banco de testes, para preparar e inspecionar. */
export const urlAdminTeste = () => trocarBanco(localSupabase().adminDbUrl, "sobra_teste");
/** sobra_app no banco principal (onde ficam auth.users), para testar permissões. */
export const urlAppPrincipal = () => trocarBanco(localSupabase().adminDbUrl, new URL(localSupabase().adminDbUrl).pathname.slice(1), "sobra_app", "sobra_local");
