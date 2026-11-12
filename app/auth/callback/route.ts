import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth";
import { emailAutorizado } from "@/lib/allowlist";

/** Retorno do Google e do link mágico: troca o código pela sessão e confere emails_autorizados (banco). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/entrar?erro=link-invalido", origin));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/entrar?erro=link-invalido", origin));
  }

  if (!(await emailAutorizado(data.user.email))) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=nao-autorizado", origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
