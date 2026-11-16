/**
 * Conferir duplicados: lançamentos com a mesma conta, o mesmo dia, o mesmo valor e o mesmo nome
 * (o trecho limpo que as regras usam: "Uber *Trip" do arquivo e "UBER TRIP" do banco são o mesmo nome).
 * Nunca apaga sozinho: quem decide é a pessoa. Puro: testado em tests/duplicados.test.ts.
 */
import { normalizarDescricao } from "@/lib/parse/normalize";
import { normalizarPadrao, sugerirPadrao } from "@/lib/padrao";

export type LinhaDup = {
  id: number;
  contaId: number;
  data: string;
  valorCentavos: number;
  descricaoOriginal: string;
  categoriaId: number | null;
  origem: "regra" | "ia" | "manual";
  precisaRevisao: boolean;
};

/** Nome usado na comparação (o mesmo trecho das regras; sem trecho válido, a descrição normalizada). */
export function nomeParaComparar(descricaoOriginal: string): string {
  return normalizarPadrao(sugerirPadrao(descricaoOriginal)) ?? normalizarDescricao(descricaoOriginal);
}

/** Chave do grupo: conta|dia|valor|nome. O servidor guarda só o HMAC dela. */
export function chaveDuplicado(l: Pick<LinhaDup, "contaId" | "data" | "valorCentavos" | "descricaoOriginal">): string {
  return `${l.contaId}|${l.data}|${l.valorCentavos}|${nomeParaComparar(l.descricaoOriginal)}`;
}

/** Grupos com 2+ lançamentos iguais, fora os que a pessoa já disse que são diferentes. Mais recentes primeiro. */
export function acharDuplicados<T extends LinhaDup>(linhas: T[], jaDecidido: (chave: string) => boolean): { chave: string; linhas: T[] }[] {
  const grupos = new Map<string, T[]>();
  for (const l of linhas) {
    const k = chaveDuplicado(l);
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  return [...grupos.entries()]
    .filter(([k, ls]) => ls.length > 1 && !jaDecidido(k))
    .map(([chave, ls]) => ({ chave, linhas: [...ls].sort((a, b) => a.id - b.id) }))
    .sort((a, b) => b.linhas[0].data.localeCompare(a.linhas[0].data) || a.chave.localeCompare(b.chave));
}

/**
 * Qual fica quando é duplicado: a categoria que você escolheu > categoria confirmada (regra/IA aceita) >
 * qualquer categoria > o mais antigo.
 */
export function qualFica(linhas: LinhaDup[]): LinhaDup {
  const peso = (l: LinhaDup) => (l.categoriaId === null ? 0 : l.origem === "manual" ? 3 : l.precisaRevisao ? 1 : 2);
  return [...linhas].sort((a, b) => peso(b) - peso(a) || a.id - b.id)[0];
}
