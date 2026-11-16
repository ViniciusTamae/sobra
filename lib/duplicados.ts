/**
 * Conferir duplicados: lançamentos com a mesma conta, o mesmo dia, o mesmo valor e o mesmo nome
 * (o trecho limpo que as regras usam: "Uber *Trip" do arquivo e "UBER TRIP" do banco são o mesmo nome).
 * Nunca apaga sozinho: quem decide é a pessoa. Puro: testado em tests/duplicados.test.ts.
 */
import { normalizarDescricao } from "@/lib/parse/normalize";
import { normalizarPadrao, sugerirPadrao } from "@/lib/padrao";
import { DIAS_MESMO_NOME } from "@/lib/pluggy-mapa";

export type LinhaDup = {
  id: number;
  contaId: number;
  data: string;
  valorCentavos: number;
  descricaoOriginal: string;
  categoriaId: number | null;
  origem: "regra" | "ia" | "manual";
  precisaRevisao: boolean;
  /** De onde veio: arquivo (CSV/OFX), banco (sync) ou lançado à mão. */
  fonte?: "arquivo" | "banco" | "manual";
};

/**
 * igual = mesma conta, dia, valor e nome.
 * entre_fontes = a mesma compra veio do arquivo e do banco com o valor ou o dia um pouco diferente
 * (parcela, compra em dólar com IOF, data de lançamento × data da compra), e o casamento automático não pegou.
 * Mesma conta + mesmo nome, uma de cada fonte, com data a até 1 dia (qualquer valor) ou a até DIAS_MESMO_NOME (5) dias (mesmo valor).
 */
export type TipoDup = "igual" | "entre_fontes";

/** Nome usado na comparação (o mesmo trecho das regras; sem trecho válido, a descrição normalizada). */
export function nomeParaComparar(descricaoOriginal: string): string {
  return normalizarPadrao(sugerirPadrao(descricaoOriginal)) ?? normalizarDescricao(descricaoOriginal);
}

/** Chave do grupo: conta|dia|valor|nome. O servidor guarda só o HMAC dela. */
export function chaveDuplicado(l: Pick<LinhaDup, "contaId" | "data" | "valorCentavos" | "descricaoOriginal">): string {
  return `${l.contaId}|${l.data}|${l.valorCentavos}|${nomeParaComparar(l.descricaoOriginal)}`;
}

const distancia = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** Pares arquivo × banco da mesma compra que não ficaram num grupo "igual" (cada linha em um par só). */
function paresEntreFontes<T extends LinhaDup>(linhas: T[]): [T, T][] {
  const doBanco = linhas.filter((l) => l.fonte === "banco").sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  const doArquivo = linhas.filter((l) => l.fonte === "arquivo");
  const usadas = new Set<number>();
  const pares: [T, T][] = [];
  for (const b of doBanco) {
    const nome = nomeParaComparar(b.descricaoOriginal);
    const par = doArquivo
      .filter(
        (a) =>
          !usadas.has(a.id) &&
          a.contaId === b.contaId &&
          (distancia(a.data, b.data) <= 1 || (distancia(a.data, b.data) <= DIAS_MESMO_NOME && a.valorCentavos === b.valorCentavos)) &&
          nomeParaComparar(a.descricaoOriginal) === nome,
      )
      // o mais perto primeiro: mesmo dia, depois o valor mais parecido
      .sort((x, y) => distancia(x.data, b.data) - distancia(y.data, b.data) || Math.abs(x.valorCentavos - b.valorCentavos) - Math.abs(y.valorCentavos - b.valorCentavos) || x.id - y.id)[0];
    if (par) {
      usadas.add(par.id);
      pares.push([par, b]);
    }
  }
  return pares;
}

/**
 * Grupos de possíveis duplicados, fora os que a pessoa já disse que são diferentes. Mais recentes primeiro.
 * Primeiro os iguais (conta|dia|valor|nome); do que sobra, os pares arquivo × banco (ver TipoDup).
 */
export function acharDuplicados<T extends LinhaDup>(
  linhas: T[],
  jaDecidido: (chave: string) => boolean,
): { chave: string; tipo: TipoDup; linhas: T[] }[] {
  const grupos = new Map<string, T[]>();
  for (const l of linhas) {
    const k = chaveDuplicado(l);
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  const iguais = [...grupos.entries()].filter(([, ls]) => ls.length > 1);
  const emGrupo = new Set(iguais.flatMap(([, ls]) => ls.map((l) => l.id)));
  const entreFontes = paresEntreFontes(linhas.filter((l) => !emGrupo.has(l.id))).map(
    ([a, b]) => [`fontes|${a.id}|${b.id}`, [a, b]] as [string, T[]],
  );
  return [
    ...iguais.map(([chave, ls]) => ({ chave, tipo: "igual" as const, ls })),
    ...entreFontes.map(([chave, ls]) => ({ chave, tipo: "entre_fontes" as const, ls })),
  ]
    .filter((g) => !jaDecidido(g.chave))
    .map(({ chave, tipo, ls }) => ({ chave, tipo, linhas: [...ls].sort((a, b) => a.id - b.id) }))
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
