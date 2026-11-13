import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { alteracaoCategoria, alterarCategoria, CategoriaProtegida, CorRepetida, DestinoInvalido, excluirCategoria, exclusaoCategoria, NomeRepetido } from "@/lib/categorias";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametro = z.coerce.number().int().positive();

/** PATCH { nome?, cor?, tipo?, orcamentoCentavos? } — mudar o tipo (fixo/variável) recalcula a meta da reserva. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/categorias/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = alteracaoCategoria.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    if (!(await alterarCategoria(id.data, entrada.data))) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof NomeRepetido) return NextResponse.json({ erro: "já existe uma categoria com esse nome", campo: "nome" }, { status: 409 });
    if (e instanceof CorRepetida) return NextResponse.json({ erro: "essa cor já é de outra categoria", campo: "cor" }, { status: 409 });
    return erroInterno("alterar categoria", e);
  }
}

/** DELETE { moverPara: id | null } — exclui a categoria; os lançamentos vão para `moverPara` ou ficam sem categoria. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/categorias/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = exclusaoCategoria.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    const r = await excluirCategoria(id.data, entrada.data.moverPara);
    if (!r.encontrada) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return NextResponse.json({ movidos: r.movidos });
  } catch (e) {
    if (e instanceof CategoriaProtegida) return NextResponse.json({ erro: "essa categoria é usada pelo app e não pode ser excluída" }, { status: 409 });
    if (e instanceof DestinoInvalido) return NextResponse.json({ erro: "categoria de destino inválida" }, { status: 400 });
    return erroInterno("excluir categoria", e);
  }
}
