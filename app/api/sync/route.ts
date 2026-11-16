import { NextResponse, type NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { segredoConfere } from "@/lib/pluggy-mapa";
import { sincronizar } from "@/lib/sync";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

// Busca no Pluggy + pipeline + IA: pode demorar mais que uma página comum.
export const maxDuration = 120;

/** Compara sem vazar tempo (hash dos dois lados: mesmo tamanho sempre). */
function iguais(a: string, b: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

/**
 * GET: chamada pelo Vercel Cron, com `Authorization: Bearer CRON_SECRET` (a Vercel manda sozinha).
 * Não usa sessão: é a única rota /api aberta no proxy.ts, e só passa com o segredo.
 */
export async function GET(request: NextRequest) {
  if (!segredoConfere(request.headers.get("authorization"), process.env.CRON_SECRET, iguais)) return naoAutenticado();
  try {
    return NextResponse.json(await sincronizar("cron"));
  } catch (e) {
    return erroInterno("sync", e);
  }
}

/** POST: "Sincronizar agora" em Ajustes (exige sessão, como as outras rotas). */
export async function POST() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await sincronizar("manual"));
  } catch (e) {
    return erroInterno("sync", e);
  }
}
