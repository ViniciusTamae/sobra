import { NextResponse } from "next/server";
import { avisoDaLeticia } from "@/lib/leticia-db";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/leticia/aviso: o aviso do canto da tela (calculado pelo app, sem IA), ou { aviso: null }. */
export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json({ aviso: await avisoDaLeticia() });
  } catch (err) {
    return erroInterno("aviso da leticia", err);
  }
}
