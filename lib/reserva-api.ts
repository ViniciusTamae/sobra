import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { OperacaoInvalida, PosicaoComSaldo, PosicaoNaoEncontrada } from "@/lib/reserva-db";
import { erroInterno } from "@/lib/sessao";

export const idDaRota = z.coerce.number().int().positive();

/** Erros conhecidos da reserva viram 404/409/400; o resto, 500 sem detalhes. */
export function respostaDeErro(contexto: string, e: unknown) {
  if (e instanceof PosicaoNaoEncontrada) return NextResponse.json({ erro: "aplicação não encontrada" }, { status: 404 });
  if (e instanceof PosicaoComSaldo) return NextResponse.json({ erro: "zere o saldo antes de excluir" }, { status: 409 });
  if (e instanceof OperacaoInvalida) return NextResponse.json({ erro: e.message }, { status: 400 });
  return erroInterno(contexto, e);
}
