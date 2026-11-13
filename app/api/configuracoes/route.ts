import { NextResponse, type NextRequest } from "next/server";
import { alteracaoConfiguracoes, alterarConfiguracoes, lerConfiguracoes, ReservaEmPosicoes } from "@/lib/configuracoes";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/configuracoes: meses da reserva e quanto já está guardado. */
export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await lerConfiguracoes());
  } catch (e) {
    return erroInterno("ler configurações", e);
  }
}

/** PATCH /api/configuracoes { mesesReserva?, reservaAtualCentavos? } */
export async function PATCH(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = alteracaoConfiguracoes.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json(await alterarConfiguracoes(entrada.data));
  } catch (e) {
    if (e instanceof ReservaEmPosicoes) return NextResponse.json({ erro: "o valor guardado agora se atualiza na tela Reserva, em cada aplicação" }, { status: 409 });
    return erroInterno("alterar configurações", e);
  }
}
