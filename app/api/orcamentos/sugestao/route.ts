import { NextResponse } from "next/server";
import { sugerirOrcamentosComIA } from "@/lib/sugestao-orcamento";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** POST /api/orcamentos/sugestao — sugestão de orçamento por categoria (não grava nada). */
export async function POST() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    return NextResponse.json(await sugerirOrcamentosComIA());
  } catch (e) {
    return erroInterno("sugerir orçamentos", e);
  }
}
