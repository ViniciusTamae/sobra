import { NextResponse, type NextRequest } from "next/server";
import { novoAporte, registrarAporte } from "@/lib/reserva-db";
import { respostaDeErro } from "@/lib/reserva-api";
import { entradaInvalida, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST { posicaoId, valorCentavos, data }: soma no saldo e grava o movimento, na mesma transação. */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = novoAporte.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    await registrarAporte(entrada.data);
    return new NextResponse(null, { status: 201 });
  } catch (e) {
    return respostaDeErro("registrar aporte", e);
  }
}
