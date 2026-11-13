import { NextResponse } from "next/server";
import { lerReserva } from "@/lib/reserva-tela";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/reserva → ResumoReserva (lib/reserva.ts), tudo em centavos. */
export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await lerReserva());
  } catch (e) {
    return erroInterno("ler reserva", e);
  }
}
