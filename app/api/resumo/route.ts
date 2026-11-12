import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { resumoParaTela } from "@/lib/resumo";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametros = z.object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

/** GET /api/resumo?mes=AAAA-MM: os números da aba Mês, calculados em lib/metrics.ts. */
export async function GET(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const p = parametros.safeParse({ mes: request.nextUrl.searchParams.get("mes") ?? undefined });
  if (!p.success) return entradaInvalida(p.error);
  try {
    return NextResponse.json(await resumoParaTela(p.data.mes));
  } catch (e) {
    return erroInterno("resumo", e);
  }
}
