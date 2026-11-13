import type { CSSProperties } from "react";

/**
 * Cascata das barras (globals.css: .cascata-x / .cascata-y): o pedaço `i` só começa quando o anterior
 * termina (atraso = i × duração). Com muitos pedaços, cada um fica mais rápido para a barra toda
 * caber em ~1,8 s (15 categorias não viram 6 s de espera).
 */
const TOTAL_MS = 1800;

export function cascata(i: number, total = 0, duracaoMs = 350): CSSProperties {
  const dur = total > 1 ? Math.min(duracaoMs, Math.round(TOTAL_MS / total)) : duracaoMs;
  return { "--i": i, "--dur": `${dur}ms` } as CSSProperties;
}
