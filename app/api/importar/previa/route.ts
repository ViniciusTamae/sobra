import { NextResponse, type NextRequest } from "next/server";
import { entradaImportacao, previaImportacao } from "@/lib/importar";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** Devolve novos / já existem / para revisar, sem salvar nada. */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = entradaImportacao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json(await previaImportacao(entrada.data));
  } catch (e) {
    return erroInterno("previa", e);
  }
}
