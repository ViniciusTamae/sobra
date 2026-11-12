"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth";
import { emailAutorizado } from "@/lib/allowlist";

export type EstadoLogin = { ok: boolean; mensagem: string; email?: string } | null;

async function callbackUrl(next: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const url = new URL("/auth/callback", `${proto}://${host}`);
  if (next !== "/") url.searchParams.set("next", next);
  return url.toString();
}

export async function enviarLink(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const next = safeNextPath(String(form.get("next") ?? "/"));

  if (!email || !email.includes("@")) {
    return { ok: false, mensagem: "Digite um e-mail válido.", email };
  }
  // Resposta igual para qualquer e-mail: não revela quem tem acesso.
  // O código só é enviado de fato para e-mails de emails_autorizados (e o banco ainda barra a criação de conta).
  const ok: EstadoLogin = { ok: true, mensagem: `Se ${email} tiver acesso, o código chega em instantes.`, email };
  if (!(await emailAutorizado(email))) return ok;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: await callbackUrl(next) },
  });

  if (error) {
    console.error("enviarLink: Supabase recusou o envio", { code: error.code, status: error.status });
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return { ok: false, mensagem: "Muitos pedidos seguidos. Espere alguns segundos e peça o código de novo.", email };
    }
    return { ok: false, mensagem: "Não deu para enviar o código agora. Tente de novo em alguns minutos.", email };
  }
  return ok;
}

/** Confere o código de 6 dígitos do e-mail e cria a sessão. */
export async function verificarCodigo(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const codigo = String(form.get("codigo") ?? "").replace(/\D/g, "");
  const next = safeNextPath(String(form.get("next") ?? "/"));

  const recusado: EstadoLogin = { ok: false, mensagem: "Código errado ou vencido. Confira o e-mail ou peça outro.", email };
  if (!(await emailAutorizado(email))) return recusado;
  if (codigo.length !== 6) {
    return { ok: false, mensagem: "O código tem 6 números.", email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: codigo, type: "email" });

  if (error || !data.user) return recusado;
  if (!(await emailAutorizado(data.user.email))) {
    await supabase.auth.signOut();
    return recusado;
  }

  redirect(next);
}

export async function entrarComGoogle(form: FormData) {
  const next = safeNextPath(String(form.get("next") ?? "/"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(next) },
  });

  if (error || !data.url) redirect("/entrar?erro=google");
  redirect(data.url);
}
