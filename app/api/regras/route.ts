import { NextResponse } from "next/server";
import { listarRegras } from "@/lib/regras";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await listarRegras());
  } catch (e) {
    return erroInterno("listar regras", e);
  }
}
