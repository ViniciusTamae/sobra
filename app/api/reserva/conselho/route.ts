import { NextResponse, type NextRequest } from "next/server";
import { conversarSobreReserva, pedidoConselho } from "@/lib/conselho-reserva-db";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST /api/reserva/conselho { pergunta?, historico }: uma rodada de "Como guardar mais" (IA com números conferidos). */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const e = pedidoConselho.safeParse(await request.json().catch(() => null));
  if (!e.success) return entradaInvalida(e.error);
  try {
    return NextResponse.json(await conversarSobreReserva(e.data));
  } catch (err) {
    return erroInterno("conselho da reserva", err);
  }
}
