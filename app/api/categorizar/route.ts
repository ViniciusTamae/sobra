import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { categorizarComIA } from "@/lib/categorize";
import { iaLigada } from "@/lib/ai";
import { entradaInvalida, erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

const entrada = z.object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

/** POST /api/categorizar { mes }: pede à IA palpites para os gastos do mês ainda sem categoria. */
export async function POST(request: NextRequest) {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  const e = entrada.safeParse(await request.json().catch(() => null));
  if (!e.success) return entradaInvalida(e.error);
  if (!iaLigada()) return NextResponse.json({ erro: "IA não configurada" }, { status: 503 });
  try {
    return NextResponse.json(await categorizarComIA({ mes: e.data.mes }));
  } catch (err) {
    return erroInterno("categorizar", err);
  }
}
