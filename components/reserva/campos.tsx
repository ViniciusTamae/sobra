"use client";

import type { ReactNode } from "react";

/** Campos no estilo do app: fundo areia, 52 px de altura, cantos de 8 px. */
export const CAMPO =
  "min-h-[52px] w-full rounded-campo border border-linha bg-campo px-4 text-[17px] focus:border-texto focus:outline-none";
export const BOTAO_CTA =
  "inline-flex min-h-[52px] items-center justify-center rounded-campo bg-cta px-6 text-[17px] font-extrabold text-cta-texto disabled:opacity-60";
export const BOTAO_CONTORNO =
  "inline-flex min-h-[52px] items-center justify-center rounded-campo border border-texto px-6 text-[16px] font-bold hover:bg-campo disabled:opacity-60";

export function Rotulo({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[14px] font-bold">
      {children}
    </label>
  );
}

export function Erro({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="text-[14px] font-semibold text-estouro">
      {texto}
    </p>
  );
}

/** Chama a API da reserva; devolve a mensagem de erro (ou null se deu certo). */
export async function enviar(url: string, method: "POST" | "PATCH" | "DELETE", corpo?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (res.status === 401) return "Sua sessão expirou. Recarregue a página e entre de novo.";
    if (res.ok) return null;
    const j = (await res.json().catch(() => null)) as { erro?: string } | null;
    if (res.status === 409 || res.status === 400) return j?.erro ? `${j.erro[0].toUpperCase()}${j.erro.slice(1)}.` : "Dados inválidos.";
    return "Não deu para salvar. Tente de novo.";
  } catch {
    return "Sem conexão. Tente de novo.";
  }
}

export const OPCOES_LIQUIDEZ = [
  { valor: "imediata", rotulo: "Liquidez diária (resgata na hora)" },
  { valor: "d1", rotulo: "Resgate em D+1" },
  { valor: "d2_mais", rotulo: "Resgate em D+2 ou mais" },
] as const;
