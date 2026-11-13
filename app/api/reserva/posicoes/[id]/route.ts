import { NextResponse, type NextRequest } from "next/server";
import { edicaoPosicao, editarPosicao, excluirPosicao } from "@/lib/reserva-db";
import { idDaRota, respostaDeErro } from "@/lib/reserva-api";
import { entradaInvalida, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** PATCH { nome?, instituicao?, liquidez?, cor?, ordem?, recebeExtrato? } */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/reserva/posicoes/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = idDaRota.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = edicaoPosicao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    await editarPosicao(id.data, entrada.data);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return respostaDeErro("editar aplicação", e);
  }
}

/** DELETE: com saldo responde 409, a não ser com ?mesmoComSaldo=1 (a tela pede confirmação antes). */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/reserva/posicoes/[id]">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = idDaRota.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  try {
    await excluirPosicao(id.data, { mesmoComSaldo: request.nextUrl.searchParams.get("mesmoComSaldo") === "1" });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return respostaDeErro("excluir aplicação", e);
  }
}
