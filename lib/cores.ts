/**
 * Paleta de feira para as categorias. Cada categoria tem uma cor só dela (o banco garante:
 * índice único em categorias.cor). As 15 primeiras são as do seed; as outras sobram para categorias novas.
 * Usada no servidor e no navegador. A migration 0004 tem a mesma lista (para corrigir cores repetidas).
 */
export const CORES = [
  "#C8452A", "#E9A93B", "#2E5EAA", "#8E4162", "#4E7D4D", "#B8742A", "#5B4B8A", "#2F8A86",
  "#3B4E7A", "#D0708A", "#7A5C3E", "#6E6A2E", "#1F5F5B", "#3F6E3E", "#A39A8A",
  "#E07A3F", "#8FA83A", "#4A90B8", "#A64CA6", "#6B8FD6", "#2D6A8F", "#9C6B9E", "#55A07A",
  "#B07D62", "#5A5A5A", "#7B3F2A", "#3A3F8F", "#17A2B8", "#E5679A",
];

/** Primeira cor da paleta que nenhuma categoria usa (comparação sem diferenciar maiúsculas). */
export function primeiraCorLivre(usadas: string[]): string | null {
  const set = new Set(usadas.map((c) => c.toUpperCase()));
  return CORES.find((c) => !set.has(c.toUpperCase())) ?? null;
}
