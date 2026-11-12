import { execSync } from "node:child_process";

export type LocalSupabase = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  mailpitUrl: string;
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
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
    throw new Error("Supabase local não está rodando. Rode `npx supabase start`.");
  }
  cache = {
    url,
    anonKey: env.ANON_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY,
    mailpitUrl: env.MAILPIT_URL ?? env.INBUCKET_URL,
  };
  return cache;
}
