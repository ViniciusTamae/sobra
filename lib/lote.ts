/**
 * Categorizar em lote: os gastos sem categoria (ou "para revisar") de todos os meses, agrupados pelo
 * mesmo trecho que o "Usar sempre" usa (lib/padrao.ts). Puro: testado em tests/lote.test.ts.
 * Pix para pessoas entra como qualquer outro grupo (regra pelo nome), sem passar pela IA.
 */
import { descricaoCurta, normalizarPadrao, sugerirPadrao } from "@/lib/padrao";
import { ehTransferencia } from "@/lib/privacidade";

export type LinhaPendente = {
  descricaoOriginal: string;
  valorCentavos: number;
  mes: string;
  /** Palpite da IA (quando "para revisar"), ou null. */
  categoriaId: number | null;
};

export type GrupoPendente = {
  /** Trecho da regra (normalizado). */
  padrao: string;
  /** Como aparece na lista ("Pix para Fulano", "IFOOD"). */
  exemplo: string;
  quantidade: number;
  /** Soma dos valores absolutos (saídas e entradas). */
  totalCentavos: number;
  primeiroMes: string;
  ultimoMes: string;
  transferencia: boolean;
  /** Categoria mais palpitada pela IA no grupo (para sugerir primeiro), ou null. */
  palpiteId: number | null;
};

export function agruparPendentes(linhas: LinhaPendente[]): GrupoPendente[] {
  const grupos = new Map<string, GrupoPendente & { palpites: Map<number, number> }>();
  for (const l of linhas) {
    const padrao = normalizarPadrao(sugerirPadrao(l.descricaoOriginal));
    if (!padrao) continue;
    let g = grupos.get(padrao);
    if (!g) {
      g = {
        padrao,
        exemplo: descricaoCurta(l.descricaoOriginal).replace(/^Débito · /, ""),
        quantidade: 0,
        totalCentavos: 0,
        primeiroMes: l.mes,
        ultimoMes: l.mes,
        transferencia: ehTransferencia(l.descricaoOriginal),
        palpiteId: null,
        palpites: new Map(),
      };
      grupos.set(padrao, g);
    }
    g.quantidade++;
    g.totalCentavos += Math.abs(l.valorCentavos);
    if (l.mes < g.primeiroMes) g.primeiroMes = l.mes;
    if (l.mes > g.ultimoMes) g.ultimoMes = l.mes;
    if (l.categoriaId !== null) g.palpites.set(l.categoriaId, (g.palpites.get(l.categoriaId) ?? 0) + 1);
  }
  return [...grupos.values()]
    .map(({ palpites, ...g }) => {
      let melhor: number | null = null;
      for (const [id, n] of palpites) if (melhor === null || n > palpites.get(melhor)!) melhor = id;
      return { ...g, palpiteId: melhor };
    })
    .sort((a, b) => b.quantidade - a.quantidade || b.totalCentavos - a.totalCentavos || a.padrao.localeCompare(b.padrao));
}
