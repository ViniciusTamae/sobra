import { NextResponse, type NextRequest } from "next/server";
import { conversarComLeticia, pedidoLeticia } from "@/lib/leticia-db";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST /api/leticia { assunto?, pergunta?, historico }: uma rodada da conversa com a LeticiaIA (números conferidos). */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const e = pedidoLeticia.safeParse(await request.json().catch(() => null));
  if (!e.success) return entradaInvalida(e.error);
  try {
    return NextResponse.json(await conversarComLeticia(e.data));
  } catch (err) {
    return erroInterno("leticia", err);
  }
}
