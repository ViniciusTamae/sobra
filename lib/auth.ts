/** E-mail em minúsculas e sem espaços; vazio vira null. A checagem de acesso está em lib/allowlist.ts (banco). */
export function normalizarEmail(email: string | null | undefined): string | null {
  const e = email?.trim().toLowerCase();
  return e ? e : null;
}

/**
 * Rotas que abrem sem sessão. Todo o resto exige login.
 * /api/sync: o cron da Vercel não tem sessão; a própria rota exige o CRON_SECRET (GET) ou a sessão (POST).
 */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/entrar" ||
    pathname === "/api/sync" ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/")
  );
}

/** Evita open redirect: só aceita caminhos internos ("/gastos"), nunca "//site" ou URLs. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/";
  }
  return next;
}
