import { NextResponse, type NextRequest } from "next/server";
import { entradaImportacao, importar } from "@/lib/importar";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** Salva só as transações novas (cifradas), categoriza por regras e registra a importação. */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = entradaImportacao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json(await importar(entrada.data), { status: 201 });
  } catch (e) {
    return erroInterno("importar", e);
  }
}
