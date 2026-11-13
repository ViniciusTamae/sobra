import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sugerirParaTransacao } from "@/lib/categorize";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const parametro = z.coerce.number().int().positive();

/** POST /api/transacoes/:id/sugestao — palpite da IA para um gasto, sem gravar nada. */
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/transacoes/[id]/sugestao">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = parametro.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  try {
    const s = await sugerirParaTransacao(id.data);
    if (!s.ok && s.motivo === "nao-encontrada") return NextResponse.json(s, { status: 404 });
    return NextResponse.json(s);
  } catch (e) {
    return erroInterno("sugestão da IA", e);
  }
}
