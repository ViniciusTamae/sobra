import "server-only";
import { db } from "@/lib/db";
import { normalizarEmail } from "@/lib/auth";

/**
 * Quem pode entrar fica no banco (tabela emails_autorizados), não em variável do site.
 * Falha fechada: sem e-mail, ou se o banco não responder, a resposta é "não".
 */
export async function emailAutorizado(email: string | null | undefined): Promise<boolean> {
  const e = normalizarEmail(email);
  if (!e) return false;
  try {
    const linhas = await db()`select 1 from public.emails_autorizados where email = ${e} limit 1`;
    return linhas.length === 1;
  } catch (erro) {
    console.error("emailAutorizado: falha ao consultar o banco", erro);
    return false;
  }
}
