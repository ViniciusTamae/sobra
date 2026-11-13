import { NextResponse, type NextRequest } from "next/server";
import { ajustarSaldo, novoAjuste } from "@/lib/reserva-db";
import { idDaRota, respostaDeErro } from "@/lib/reserva-api";
import { entradaInvalida, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST { saldoCentavos, data }: saldo de hoje (ex.: com rendimento); grava a diferença como "ajuste". */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/reserva/posicoes/[id]/ajuste">) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const id = idDaRota.safeParse((await ctx.params).id);
  if (!id.success) return entradaInvalida(id.error);
  const entrada = novoAjuste.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    await ajustarSaldo(id.data, entrada.data);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return respostaDeErro("ajustar saldo", e);
  }
}
