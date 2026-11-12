import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { excluirTransacao } from "@/lib/transacoes";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametro = z.coerce.number().int().positive();

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/transacoes/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  try {
    if (!(await excluirTransacao(id.data))) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return erroInterno("excluir transação", e);
  }
}
