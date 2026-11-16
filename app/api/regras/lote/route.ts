import { NextResponse, type NextRequest } from "next/server";
import { categorizacaoEmLote, categorizarGrupo, PadraoInvalido } from "@/lib/transacoes";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST /api/regras/lote { padrao, categoriaId }: cria a regra e categoriza o grupo inteiro (todos os meses). */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const e = categorizacaoEmLote.safeParse(await request.json().catch(() => null));
  if (!e.success) return entradaInvalida(e.error);
  try {
    return NextResponse.json(await categorizarGrupo(e.data));
  } catch (err) {
    if (err instanceof PadraoInvalido) return NextResponse.json({ erro: "trecho inválido (mín. 3 letras ou números)" }, { status: 400 });
    if (err instanceof Error && /foreign key/.test(err.message)) return NextResponse.json({ erro: "categoria não existe" }, { status: 400 });
    return erroInterno("categorizar em lote", err);
  }
}
