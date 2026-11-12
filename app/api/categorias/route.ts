import { NextResponse, type NextRequest } from "next/server";
import { CorRepetida, criarCategoria, listarCategoriasCompletas, NomeRepetido, novaCategoria, SemCorLivre } from "@/lib/categorias";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await listarCategoriasCompletas());
  } catch (e) {
    return erroInterno("listar categorias", e);
  }
}

export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = novaCategoria.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json(await criarCategoria(entrada.data), { status: 201 });
  } catch (e) {
    if (e instanceof NomeRepetido) return NextResponse.json({ erro: "já existe uma categoria com esse nome", campo: "nome" }, { status: 409 });
    if (e instanceof SemCorLivre) return NextResponse.json({ erro: "todas as cores da paleta já estão em uso" }, { status: 409 });
    if (e instanceof CorRepetida) return NextResponse.json({ erro: "essa cor já é de outra categoria", campo: "cor" }, { status: 409 });
    return erroInterno("criar categoria", e);
  }
}
