import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { desmarcarFixo, marcarFixo } from "@/lib/fixos";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametro = z.coerce.number().int().positive();

/** PUT: marca o gasto (e os iguais) como fixo. */
export async function PUT(_request: NextRequest, ctx: RouteContext<"/api/transacoes/[id]/fixo">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  try {
    const padrao = await marcarFixo(id.data);
    if (padrao === null) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return NextResponse.json({ padrao });
  } catch (e) {
    return erroInterno("marcar fixo", e);
  }
}

/** DELETE: tira a marca de fixo do gasto (e dos iguais). */
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/transacoes/[id]/fixo">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  try {
    if (!(await desmarcarFixo(id.data))) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return erroInterno("desmarcar fixo", e);
  }
}
