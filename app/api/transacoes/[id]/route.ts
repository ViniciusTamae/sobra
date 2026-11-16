import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { excluirTransacao, PadraoInvalido, trocaDeCategoria, trocarCategoria } from "@/lib/transacoes";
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

/** Troca a categoria; com criarRegra: { padrao, alcance } cria a regra e/ou aplica nos gastos sem categoria. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/transacoes/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = trocaDeCategoria.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    const r = await trocarCategoria(id.data, entrada.data);
    if (!r.encontrada) return NextResponse.json({ erro: "não encontrada" }, { status: 404 });
    return NextResponse.json({ aplicadaEm: r.aplicadaEm, meses: r.meses });
  } catch (e) {
    if (e instanceof PadraoInvalido) return NextResponse.json({ erro: "padrão da regra inválido (mín. 3 letras ou números)" }, { status: 400 });
    if (e instanceof Error && /foreign key/.test(e.message)) return NextResponse.json({ erro: "categoria não existe" }, { status: 400 });
    return erroInterno("trocar categoria", e);
  }
}
