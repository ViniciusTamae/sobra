"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail, safeNextPath } from "@/lib/auth";

export type EstadoLogin = { ok: boolean; mensagem: string } | null;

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
    return { ok: false, mensagem: "Digite um e-mail válido." };
  }
  // Nem envia o link para quem não está na lista.
  if (!isAllowedEmail(email)) {
    return { ok: false, mensagem: "Este e-mail não tem acesso ao Sobra." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: await callbackUrl(next) },
  });

  if (error) {
    return { ok: false, mensagem: "Não deu para enviar o link agora. Tente de novo em alguns minutos." };
  }
  return { ok: true, mensagem: `Link enviado para ${email}. Abra o e-mail neste aparelho.` };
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
