import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { previaDaRegra } from "@/lib/transacoes";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const consulta = z.object({
  padrao: z.string().trim().min(1).max(80),
  excluir: z.coerce.number().int().positive().optional(),
});

/** GET /api/regras/previa?padrao=…&excluir=id: quantos gastos sem categoria o trecho pegaria hoje (e em quantos meses). */
export async function GET(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const q = consulta.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!q.success) return entradaInvalida(q.error);
  try {
    const r = await previaDaRegra(q.data.padrao, q.data.excluir ?? null);
    return NextResponse.json(r ?? { gastos: 0, meses: 0, invalido: true });
  } catch (e) {
    return erroInterno("prévia da regra", e);
  }
}
