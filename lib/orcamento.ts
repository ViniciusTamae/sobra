import { gastosPorCategoria, mesesComDados, type TransacaoMetrica } from "@/lib/metrics";
import { reais } from "@/lib/format";
import { numerosConferem } from "@/lib/dica";

/**
 * Sugestão de orçamento por categoria (botão "Sugerir orçamentos" em Ajustes).
 * Os VALORES saem daqui (código), nunca da IA; a IA só explica o porquê (lib/sugestao-orcamento.ts).
 *
 *   Categoria fixa      → o MAIOR valor mensal: cobre a conta mesmo no mês mais caro.
 *   Categoria variável  → a MÉDIA dos meses, mas nunca abaixo do maior valor dos gastos
 *                         marcados como fixos dentro dela (ex.: o celular em "Outros").
 *   Receita             → fora (não tem orçamento de gasto).
 * Base: até os 3 últimos meses com dados ANTES do mês de hoje (o mês corrente ainda não fechou);
 * se só houver o mês de hoje, usa ele. Valores arredondados para cima, de R$ 10 em R$ 10.
 */

export type CategoriaParaOrcamento = {
  id: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel" | "receita";
  orcamentoCentavos: number | null;
};

export type SugestaoOrcamento = {
  categoriaId: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel";
  atualCentavos: number | null;
  sugeridoCentavos: number;
  mediaCentavos: number;
  maiorCentavos: number;
  /** Maior valor mensal dos gastos marcados como fixos nesta categoria (variável). */
  fixosMarcadosCentavos: number;
  base: "maior" | "media" | "fixos";
  /** Motivo escrito pelo app (sem IA), com os números da sugestão. */
  motivo: string;
};

export const MESES_BASE = 3;

/** Arredonda para cima, de R$ 10 em R$ 10. */
export const arredondar10 = (centavos: number) => Math.ceil(centavos / 1000) * 1000;

/** Meses usados na conta: até 3 com dados antes de `mesHoje`; se não houver, o próprio `mesHoje` (se tiver dados). */
export function mesesDaBase(ts: TransacaoMetrica[], mesHoje: string, n = MESES_BASE): string[] {
  const todos = mesesComDados(ts);
  const anteriores = todos.filter((m) => m < mesHoje).slice(0, n);
  if (anteriores.length) return anteriores;
  return todos.includes(mesHoje) ? [mesHoje] : [];
}

/** Quanto saiu, no mês, nos gastos marcados como fixos (estorno marcado abate), por categoria. */
function fixosMarcadosNoMes(ts: TransacaoMetrica[], mes: string): Map<number, number> {
  const m = new Map<number, number>();
  for (const t of ts) {
    if (t.mes !== mes || t.ignorarNoTotal || !t.marcadoFixo || t.categoriaId === null) continue;
    const gasto = t.valorCentavos < 0 || t.contaTipo === "cartao"; // positivo no cartão = estorno
    if (!gasto) continue;
    m.set(t.categoriaId, (m.get(t.categoriaId) ?? 0) - t.valorCentavos);
  }
  return m;
}

export function sugerirOrcamentos(ts: TransacaoMetrica[], categorias: CategoriaParaOrcamento[], mesHoje: string): { meses: string[]; sugestoes: SugestaoOrcamento[] } {
  const meses = mesesDaBase(ts, mesHoje);
  if (meses.length === 0) return { meses, sugestoes: [] };

  const porMes = meses.map((m) => new Map(gastosPorCategoria(ts, m).map((f) => [f.categoriaId, f.centavos])));
  const fixosPorMes = meses.map((m) => fixosMarcadosNoMes(ts, m));
  const sugestoes: SugestaoOrcamento[] = [];

  for (const c of categorias) {
    if (c.tipo === "receita") continue;
    const valores = porMes.map((mp) => Math.max(0, mp.get(c.id) ?? 0));
    const maior = Math.max(...valores);
    if (maior <= 0) continue; // nunca gastou: sem base para sugerir
    const media = Math.round(valores.reduce((s, v) => s + v, 0) / valores.length);
    const fixos = Math.max(0, ...fixosPorMes.map((mp) => mp.get(c.id) ?? 0));

    let base: SugestaoOrcamento["base"];
    let valor: number;
    if (c.tipo === "fixo") {
      base = "maior";
      valor = maior;
    } else if (fixos > media) {
      base = "fixos";
      valor = fixos;
    } else {
      base = "media";
      valor = media;
    }
    const sugerido = arredondar10(valor);
    const nMeses = meses.length === 1 ? "no único mês importado" : `nos últimos ${meses.length} meses`;
    const motivo =
      base === "maior"
        ? `É fixa: o maior mês foi ${reais(maior)} ${nMeses}, então o orçamento cobre até o mês mais caro.`
        : base === "fixos"
          ? `Tem gastos marcados como fixos (até ${reais(fixos)} por mês), então o orçamento não fica abaixo deles. A média foi ${reais(media)}.`
          : `Média de ${reais(media)} por mês ${nMeses}.`;

    sugestoes.push({
      categoriaId: c.id,
      nome: c.nome,
      cor: c.cor,
      tipo: c.tipo,
      atualCentavos: c.orcamentoCentavos,
      sugeridoCentavos: sugerido,
      mediaCentavos: media,
      maiorCentavos: maior,
      fixosMarcadosCentavos: fixos,
      base,
      motivo,
    });
  }
  // Fixas primeiro, depois as maiores sugestões.
  sugestoes.sort((a, b) => Number(b.tipo === "fixo") - Number(a.tipo === "fixo") || b.sugeridoCentavos - a.sugeridoCentavos);
  return { meses, sugestoes };
}

/** O que vai para a IA (só nomes de categoria e valores em reais, já calculados aqui). */
export function resumoDasSugestoes(meses: string[], s: SugestaoOrcamento[]) {
  const r = (c: number) => Math.round(c) / 100;
  return {
    meses_usados: meses.length,
    categorias: s.map((x) => ({
      categoria: x.nome,
      tipo: x.tipo,
      orcamento_sugerido: r(x.sugeridoCentavos),
      media_mensal: r(x.mediaCentavos),
      maior_mes: r(x.maiorCentavos),
      fixos_marcados_maior_mes: r(x.fixosMarcadosCentavos),
      base: x.base,
    })),
  };
}

export const SCHEMA_MOTIVOS = {
  type: "object",
  properties: {
    motivos: { type: "array", items: { type: "object", properties: { categoria: { type: "string" }, motivo: { type: "string" } }, required: ["categoria", "motivo"] } },
  },
  required: ["motivos"],
} as const;

export function montarPedidoMotivos(resumo: ReturnType<typeof resumoDasSugestoes>) {
  return [
    {
      role: "system" as const,
      content:
        "Você explica sugestões de orçamento mensal para uma pessoa no Brasil. Os valores JÁ FORAM CALCULADOS pelo app: " +
        "não mude, não recalcule e não invente números. Para cada categoria, escreva UMA frase curta (até 30 palavras), " +
        "em português do Brasil, dizendo por que o orçamento sugerido faz sentido: base \"maior\" = categoria fixa, usa o maior mês; " +
        "\"media\" = média dos meses; \"fixos\" = tem gastos fixos marcados e o orçamento não fica abaixo deles. " +
        "Use SOMENTE números do JSON, escritos como R$ 1.234,56. Responda só com JSON, no campo \"motivos\".",
    },
    { role: "user" as const, content: JSON.stringify(resumo) },
  ];
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * Motivos da IA que passam na conferência: categoria existente, frase de tamanho razoável e
 * todo número citado presente no resumo (até R$ 1 de arredondamento). O resto é descartado.
 */
export function filtrarMotivos(bruto: unknown, resumo: ReturnType<typeof resumoDasSugestoes>): Map<string, string> {
  const ok = new Map<string, string>();
  const motivos = (bruto as { motivos?: unknown })?.motivos;
  if (!Array.isArray(motivos)) return ok;
  const nomes = new Map(resumo.categorias.map((c) => [semAcento(c.categoria), c.categoria]));
  for (const m of motivos) {
    if (!m || typeof m !== "object") continue;
    const { categoria, motivo } = m as { categoria?: unknown; motivo?: unknown };
    if (typeof categoria !== "string" || typeof motivo !== "string") continue;
    const nome = nomes.get(semAcento(categoria));
    const texto = motivo.trim();
    if (!nome || ok.has(nome) || texto.length < 10 || texto.length > 300 || !numerosConferem(texto, resumo)) continue;
    ok.set(nome, texto);
  }
  return ok;
}
