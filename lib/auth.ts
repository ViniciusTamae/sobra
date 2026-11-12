/**
 * Lista de e-mails autorizados (ALLOWED_EMAILS, separados por vírgula).
 * Falha fechada: sem lista configurada, ninguém entra.
 */
export function parseAllowedEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0);
}

export function isAllowedEmail(
  email: string | null | undefined,
  raw: string | undefined = process.env.ALLOWED_EMAILS,
): boolean {
  if (!email) return false;
  return parseAllowedEmails(raw).includes(email.trim().toLowerCase());
}

/** Rotas que abrem sem sessão. Todo o resto exige login. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/entrar" ||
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
