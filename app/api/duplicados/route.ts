import { NextResponse, type NextRequest } from "next/server";
import { decidirDuplicado, decisaoDuplicado, GrupoInvalido } from "@/lib/duplicados-db";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST /api/duplicados { ids, decisao: "apagar_copias" | "diferentes" } */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const e = decisaoDuplicado.safeParse(await request.json().catch(() => null));
  if (!e.success) return entradaInvalida(e.error);
  try {
    return NextResponse.json(await decidirDuplicado(e.data));
  } catch (err) {
    if (err instanceof GrupoInvalido) return NextResponse.json({ erro: "esses lançamentos não são mais um grupo de duplicados" }, { status: 409 });
    return erroInterno("decidir duplicado", err);
  }
}
