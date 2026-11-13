"use client";

import { useEffect, useRef, useState } from "react";
import { reais, reaisInteiros } from "@/lib/format";
import { reaisTruncados, umaCasaDecimal } from "@/lib/reserva";

/**
 * Número grande que conta até o valor (de 0 na abertura; do valor anterior quando muda depois de uma ação).
 * O valor final vem sempre do servidor (lib/metrics.ts / lib/reserva.ts); aqui só se anima o caminho até ele.
 * Com "reduzir movimento", mostra o valor final na hora.
 */
export type FormatoNumero = "reais" | "reaisInteiros" | "reaisTruncados" | "umaCasa" | "inteiro";

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export function formatarNumero(v: number, formato: FormatoNumero): string {
  switch (formato) {
    case "reais":
      return reais(Math.round(v));
    case "reaisInteiros":
      return reaisInteiros(v);
    case "reaisTruncados":
      return reaisTruncados(v);
    case "umaCasa":
      return umaCasaDecimal(Math.round(v * 10) / 10);
    case "inteiro":
      return inteiro.format(Math.round(v));
  }
}

const suave = (t: number) => 1 - Math.pow(1 - t, 3); // desacelera no fim

export function semMovimento(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Valor que anda de `de` até `valor` em `duracao` ms (depois de `atraso` ms). */
export function useContagem(valor: number, { duracao = 1100, atraso = 0, de = 0 }: { duracao?: number; atraso?: number; de?: number } = {}): number {
  const [atual, setAtual] = useState(de);
  const mostrado = useRef(de);
  const primeira = useRef(true);

  useEffect(() => {
    // Na abertura sai de `de`; nas mudanças seguintes, do que está na tela (ex.: aporte: antigo → novo)
    const inicio = primeira.current ? de : mostrado.current;
    const espera = primeira.current ? atraso : 0;
    primeira.current = false;
    if (semMovimento() || inicio === valor) {
      mostrado.current = valor;
      const id = requestAnimationFrame(() => setAtual(valor));
      return () => cancelAnimationFrame(id);
    }
    let quadro = 0;
    let comeco = 0;
    const passo = (agora: number) => {
      if (!comeco) comeco = agora + espera;
      const t = Math.min(1, Math.max(0, (agora - comeco) / duracao));
      const v = inicio + (valor - inicio) * suave(t);
      mostrado.current = t >= 1 ? valor : v;
      setAtual(t >= 1 ? valor : v);
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
    // `de`, `atraso` e `duracao` só valem na abertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  return atual;
}

export function NumeroAnimado({
  valor,
  formato,
  duracao,
  atraso,
  de,
}: {
  valor: number;
  formato: FormatoNumero;
  duracao?: number;
  atraso?: number;
  de?: number;
}) {
  const atual = useContagem(valor, { duracao, atraso, de });
  // data-valor-final: o que a tela vai mostrar quando terminar (testes e leitores conferem por aqui)
  return <span data-valor-final={formatarNumero(valor, formato)}>{formatarNumero(atual, formato)}</span>;
}
