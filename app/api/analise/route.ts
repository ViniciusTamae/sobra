import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { dicaDoMes } from "@/lib/analise";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametros = z.object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), forcar: z.boolean().optional() });

/**
 * POST /api/analise?mes=AAAA-MM  { forcar?: true }
 * Gera (ou reaproveita) a dica do mês. Nenhum número da tela vem daqui: só o texto da dica.
 */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const corpo = (await request.json().catch(() => ({}))) as { forcar?: boolean };
  const p = parametros.safeParse({ mes: request.nextUrl.searchParams.get("mes") ?? undefined, forcar: corpo?.forcar });
  if (!p.success) return entradaInvalida(p.error);
  try {
    return NextResponse.json(await dicaDoMes(p.data.mes, p.data.forcar ?? false));
  } catch (e) {
    return erroInterno("analise", e);
  }
}
