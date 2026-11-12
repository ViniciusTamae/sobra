import "server-only";
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { createClient } from "@/lib/supabase/server";
import { emailAutorizado } from "@/lib/allowlist";

/**
 * Toda rota /api confere a sessão por conta própria (o proxy.ts é a primeira barreira, esta é a segunda).
 * Devolve o e-mail do usuário ou null.
 */
export async function usuarioAutorizado(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email || !(await emailAutorizado(user.email))) return null;
  return user.email;
}

export const naoAutenticado = () => NextResponse.json({ erro: "não autenticado" }, { status: 401 });

export const entradaInvalida = (e: ZodError) =>
  NextResponse.json({ erro: "dados inválidos", detalhes: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });

/** Erro inesperado: registra no servidor e responde sem vazar detalhes. */
export function erroInterno(contexto: string, e: unknown) {
  console.error(`${contexto}:`, e instanceof Error ? e.message : e);
  return NextResponse.json({ erro: "erro interno" }, { status: 500 });
}
