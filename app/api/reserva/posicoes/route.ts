import { NextResponse, type NextRequest } from "next/server";
import { criarPosicao, listarPosicoes, novaPosicao } from "@/lib/reserva-db";
import { respostaDeErro } from "@/lib/reserva-api";
import { entradaInvalida, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/reserva/posicoes → Posicao[] na ordem da tela. */
export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await listarPosicoes());
  } catch (e) {
    return respostaDeErro("listar aplicações", e);
  }
}

/** POST { nome, instituicao?, liquidez, status, cor?, saldoCentavos } → { id } */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = novaPosicao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json({ id: await criarPosicao(entrada.data) }, { status: 201 });
  } catch (e) {
    return respostaDeErro("criar aplicação", e);
  }
}
