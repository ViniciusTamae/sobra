import { NextResponse, type NextRequest } from "next/server";
import { aplicarPosicao, novaAplicacao } from "@/lib/reserva-db";
import { idDaRota, respostaDeErro } from "@/lib/reserva-api";
import { entradaInvalida, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST { destinoId, data }: "Marcar como aplicado" — o saldo todo vai para a aplicação de destino. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/reserva/posicoes/[id]/aplicar">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = idDaRota.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = novaAplicacao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    await aplicarPosicao(id.data, entrada.data);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return respostaDeErro("marcar como aplicado", e);
  }
}
