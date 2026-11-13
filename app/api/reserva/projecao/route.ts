import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { projetar } from "@/lib/reserva";
import { lerReserva } from "@/lib/reserva-tela";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const aporte = z.coerce.number().int().positive().max(100_000_000_000);

/** GET /api/reserva/projecao?aporte=100000 → Projecao (ou null se não fecha). O navegador também calcula sozinho. */
export async function GET(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const a = aporte.safeParse(request.nextUrl.searchParams.get("aporte"));
  if (!a.success) return entradaInvalida(a.error);
  try {
    const r = await lerReserva();
    return NextResponse.json(projetar(r.guardadoCentavos, r.metaCentavos, a.data, r.mesHoje));
  } catch (e) {
    return erroInterno("projetar reserva", e);
  }
}
