import { mesAnterior, mesesComDados, totaisDoMes, type TransacaoMetrica } from "@/lib/metrics";

/**
 * Tela Reserva de emergência: cálculos puros, em centavos. Usados no servidor (resumo) e no
 * navegador (simulador "E se eu guardar por mês…"). Nenhum número vem da IA.
 */

export type Liquidez = "imediata" | "d1" | "d2_mais" | "conta_corrente";
export type StatusPosicao = "aplicado" | "a_aplicar";
export type Posicao = {
  id: number;
  nome: string;
  instituicao: string | null;
  liquidez: Liquidez;
  status: StatusPosicao;
  cor: string;
  /** Saldo de hoje (já com as aplicações/resgates do extrato, se a posição recebe o extrato). */
  saldoCentavos: number;
  ordem: number;
  recebeExtrato: boolean;
};

export type PontoSerie = { mes: string; centavos: number };
export type Projecao = { meses: number; mesAno: string; serie: PontoSerie[] };
export type Simulacao = { aporteCentavos: number; meses: number; mesAno: string };

export type ResumoReserva = {
  guardadoCentavos: number;
  /** meses × custo fixo médio (o que a meta seria no automático). */
  metaCalculadaCentavos: number;
  /** A meta foi escrita pela pessoa. */
  metaDigitada: boolean;
  aplicadoCentavos: number;
  aAplicarCentavos: number;
  metaCentavos: number;
  custoFixoMensalCentavos: number;
  mesesReserva: number;
  pctMeta: number;
  pctMetaSoAplicado: number;
  mesesCobertos: number;
  faltaCentavos: number;
  ritmoMensalCentavos: number;
  projecao: Projecao | null;
  simulacoes: Simulacao[];
  posicoes: Posicao[];
  provisorio: boolean;
  /** Meses provisórios usados no ritmo (AAAA-MM), para o aviso "Ritmo calculado com outubro provisório." */
  mesesProvisorios: string[];
  /** Mês de hoje (AAAA-MM): início da projeção. */
  mesHoje: string;
};

/** Cores das aplicações (dado, não token; iguais nos dois temas): verde e azul primeiro, como no desenho. */
export const CORES_RESERVA = ["#4E7D4D", "#2E5EAA", "#E9A93B", "#8E4162", "#2F8A86", "#5B4B8A", "#B8742A", "#D0708A"];

/** Acima disso a projeção não desenha série ("mais de 10 anos"). */
export const MESES_MAXIMOS_PROJECAO = 120;
export const APORTES_SIMULADOS = [100000, 200000] as const;

const ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-11" + 8 → "2027-07" */
export function mesMais(mes: string, n: number): string {
  return mesAnterior(mes, -n);
}

/** "2027-07" → "jul" */
export function mesCurto(mes: string): string {
  return ABREV[Number(mes.slice(5, 7)) - 1];
}

/** "2027-07" → "jul/2027" */
export function mesAno(mes: string): string {
  return `${mesCurto(mes)}/${mes.slice(0, 4)}`;
}

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const umaCasa = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Valores grandes da tela: trunca os centavos (nunca arredonda para cima). 1234599 → "R$ 12.345" */
export function reaisTruncados(centavos: number): string {
  return `R$ ${inteiro.format(Math.floor(Math.max(0, centavos) / 100))}`;
}

/** Rótulo do gráfico: 1234599 → "12,3 mil" */
export function milCurto(centavos: number): string {
  return `${umaCasa.format(centavos / 100000)} mil`;
}

/** 3.1 → "3,1" */
export function umaCasaDecimal(n: number): string {
  return umaCasa.format(n);
}

/** Texto da liquidez: detalhe da lista (celular) e coluna "Resgate" (computador). */
export const LIQUIDEZ: Record<Liquidez, { detalhe: string; resgate: string }> = {
  imediata: { detalhe: "liquidez diária", resgate: "na hora" },
  d1: { detalhe: "resgate em D+1", resgate: "D+1" },
  d2_mais: { detalhe: "resgate em D+2 ou mais", resgate: "D+2 ou mais" },
  conta_corrente: { detalhe: "conta corrente", resgate: "conta corrente" },
};

/** "Nubank · liquidez diária" / "Conta corrente · ainda sem destino" */
export function detalhePosicao(p: Pick<Posicao, "instituicao" | "liquidez" | "status">): string {
  const segundo = p.status === "a_aplicar" ? "ainda sem destino" : LIQUIDEZ[p.liquidez].detalhe;
  return [p.instituicao, segundo].filter(Boolean).join(" · ");
}

/**
 * Ritmo = média da sobra dos 3 últimos meses fechados (com dados e anteriores ao mês de hoje).
 * Sem meses fechados, ritmo 0 (sem projeção).
 */
export function ritmoMensal(ts: TransacaoMetrica[], mesHoje: string): { ritmoCentavos: number; meses: string[] } {
  const meses = mesesComDados(ts).filter((m) => m < mesHoje).slice(0, 3);
  if (!meses.length) return { ritmoCentavos: 0, meses };
  const soma = meses.reduce((s, m) => s + totaisDoMes(ts, m).sobrouCentavos, 0);
  return { ritmoCentavos: Math.round(soma / meses.length), meses };
}

/** Meses até a meta guardando `aporte` por mês; null se não fecha (aporte ≤ 0, sem meta ou meta já atingida). */
export function projetar(guardado: number, meta: number, aporte: number, mesHoje: string): Projecao | null {
  if (meta <= 0 || aporte <= 0 || guardado >= meta) return null;
  const meses = Math.ceil((meta - guardado) / aporte);
  const serie =
    meses > MESES_MAXIMOS_PROJECAO
      ? []
      : Array.from({ length: meses + 1 }, (_, i) => ({ mes: mesMais(mesHoje, i), centavos: Math.min(guardado + aporte * i, meta) }));
  return { meses, mesAno: mesAno(mesMais(mesHoje, meses)), serie };
}

/** Chips do simulador: R$ 1.000, ritmo atual e R$ 2.000 (sem repetir, em ordem; só aportes positivos). */
export function simular(guardado: number, meta: number, ritmo: number, mesHoje: string): Simulacao[] {
  if (meta <= 0 || guardado >= meta) return [];
  const aportes = [...new Set([APORTES_SIMULADOS[0], ritmo, APORTES_SIMULADOS[1]])].filter((a) => a > 0).sort((a, b) => a - b);
  return aportes.map((a) => {
    const p = projetar(guardado, meta, a, mesHoje)!;
    return { aporteCentavos: a, meses: p.meses, mesAno: p.mesAno };
  });
}

const pct = (parte: number, meta: number) => (meta > 0 ? Math.round((parte / meta) * 100) : 0);

export function resumoReserva(e: {
  posicoes: Posicao[];
  metaCentavos: number;
  metaCalculadaCentavos?: number;
  metaDigitada?: boolean;
  mesesReserva: number;
  ritmoMensalCentavos: number;
  mesesProvisorios?: string[];
  mesHoje: string;
}): ResumoReserva {
  const saldo = (p: Posicao) => Math.max(0, p.saldoCentavos);
  const aplicado = e.posicoes.filter((p) => p.status === "aplicado").reduce((s, p) => s + saldo(p), 0);
  const aAplicar = e.posicoes.filter((p) => p.status === "a_aplicar").reduce((s, p) => s + saldo(p), 0);
  const guardado = aplicado + aAplicar;
  const meta = Math.max(0, e.metaCentavos);
  const meses = e.mesesReserva;
  return {
    guardadoCentavos: guardado,
    metaCalculadaCentavos: e.metaCalculadaCentavos ?? meta,
    metaDigitada: e.metaDigitada ?? false,
    aplicadoCentavos: aplicado,
    aAplicarCentavos: aAplicar,
    metaCentavos: meta,
    custoFixoMensalCentavos: meses > 0 ? Math.round(meta / meses) : 0,
    mesesReserva: meses,
    pctMeta: pct(guardado, meta),
    pctMetaSoAplicado: pct(aplicado, meta),
    // guardado × meses / meta (em vez de guardado / custo mensal) evita erro de arredondamento
    mesesCobertos: meta > 0 ? Math.round(((guardado * meses) / meta) * 10) / 10 : 0,
    faltaCentavos: Math.max(meta - guardado, 0),
    ritmoMensalCentavos: e.ritmoMensalCentavos,
    projecao: projetar(guardado, meta, e.ritmoMensalCentavos, e.mesHoje),
    simulacoes: simular(guardado, meta, e.ritmoMensalCentavos, e.mesHoje),
    posicoes: [...e.posicoes].sort((a, b) => a.ordem - b.ordem || a.id - b.id),
    provisorio: (e.mesesProvisorios ?? []).length > 0,
    mesesProvisorios: e.mesesProvisorios ?? [],
    mesHoje: e.mesHoje,
  };
}

/** Preenchimento de cada bloco (0 a 1), de baixo para cima: 3,1 meses → [1, 1, 1, 0.1, 0, 0]. */
export function preenchimentoBlocos(mesesCobertos: number, mesesReserva: number): number[] {
  return Array.from({ length: mesesReserva }, (_, i) => Math.min(1, Math.max(0, mesesCobertos - i)));
}

/** Até `max` barras no gráfico: com muitos meses, pula de k em k e sempre mantém o primeiro e o último. */
export function amostrarSerie(serie: PontoSerie[], max = 25): PontoSerie[] {
  if (serie.length <= max) return serie;
  const passo = Math.ceil((serie.length - 1) / (max - 1));
  const out = serie.filter((_, i) => i % passo === 0);
  if (out[out.length - 1] !== serie[serie.length - 1]) out.push(serie[serie.length - 1]);
  return out;
}
