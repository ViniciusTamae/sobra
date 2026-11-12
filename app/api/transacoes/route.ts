import { NextResponse, type NextRequest } from "next/server";
import { criarTransacao, filtroTransacoes, listarTransacoes, novaTransacao, resumirFiltro } from "@/lib/transacoes";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/transacoes?mes=AAAA-MM&categoria=&busca= */
export async function GET(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const p = request.nextUrl.searchParams;
  const filtro = filtroTransacoes.safeParse({
    mes: p.get("mes") ?? undefined,
    categoria: p.get("categoria") || undefined,
    busca: p.get("busca") || undefined,
  });
  if (!filtro.success) return entradaInvalida(filtro.error);
  try {
    const transacoes = await listarTransacoes(filtro.data);
    return NextResponse.json({ transacoes, resumo: resumirFiltro(transacoes) });
  } catch (e) {
    return erroInterno("listar transações", e);
  }
}

/** "+ Gasto" lançado na mão. */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const entrada = novaTransacao.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return entradaInvalida(entrada.error);
  try {
    return NextResponse.json(await criarTransacao(entrada.data), { status: 201 });
  } catch (e) {
    return erroInterno("criar transação", e);
  }
}
