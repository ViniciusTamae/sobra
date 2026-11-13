/**
 * Métricas do mês. Funções puras: recebem transações já decifradas e devolvem números em centavos.
 * Nenhum número da tela vem da IA: tudo sai daqui (docs/SPEC.md, "Pipeline", etapa 4).
 *
 * Convenções:
 * - Entrou = valores positivos da CONTA (PIX recebido, salário…), fora pagamento de fatura.
 * - Saiu = gastos (valores negativos). Positivo no CARTÃO é estorno: abate o gasto, não é renda.
 * - Transações com ignorarNoTotal (pagamento de fatura) ficam fora de tudo.
 * - O mês de cada transação é o de referência (`mes`): no cartão, o mês em que a fatura vence.
 */

export type TransacaoMetrica = {
  data: string; // AAAA-MM-DD (data real da compra)
  mes: string; // AAAA-MM em que conta nos totais (cartão: mês do vencimento da fatura)
  descricao: string; // normalizada
  descricaoOriginal: string;
  valorCentavos: number;
  contaTipo: "cartao" | "conta";
  categoriaId: number | null;
  categoriaNome: string | null;
  categoriaCor: string | null;
  categoriaTipo: "fixo" | "variavel" | "receita" | null;
  ignorarNoTotal: boolean;
  /** Marcado como fixo pela descrição ("Gasto fixo" nos detalhes), mesmo em categoria variável. */
  marcadoFixo?: boolean;
};

export type FatiaCategoria = {
  categoriaId: number | null;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel" | "receita" | null;
  centavos: number; // positivo: quanto saiu
};

/** Sem categoria é listrado (não confunde com a categoria Outros, que é cinza liso). */
export const SEM_CATEGORIA = {
  nome: "Sem categoria",
  cor: "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--empty) 3px 6px)",
};
export const COR_OUTROS = "var(--cat-outros)";

const doMes = (ts: TransacaoMetrica[], mes: string) => ts.filter((t) => t.mes === mes && !t.ignorarNoTotal);
const ehEstorno = (t: TransacaoMetrica) => t.valorCentavos > 0 && t.contaTipo === "cartao";
const ehGasto = (t: TransacaoMetrica) => t.valorCentavos < 0;
const ehEntrada = (t: TransacaoMetrica) => t.valorCentavos > 0 && t.contaTipo === "conta";

/** "2026-10" → "2026-09" */
export function mesAnterior(mes: string, n = 1): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Meses (AAAA-MM) que têm alguma transação, do mais recente ao mais antigo. */
export function mesesComDados(ts: TransacaoMetrica[]): string[] {
  return [...new Set(ts.map((t) => t.mes))].sort().reverse();
}

export type Totais = { entrouCentavos: number; saiuCentavos: number; sobrouCentavos: number };

export function totaisDoMes(ts: TransacaoMetrica[], mes: string): Totais {
  const lista = doMes(ts, mes);
  const entrou = lista.filter(ehEntrada).reduce((s, t) => s + t.valorCentavos, 0);
  const gastos = lista.filter(ehGasto).reduce((s, t) => s - t.valorCentavos, 0);
  const estornos = lista.filter(ehEstorno).reduce((s, t) => s + t.valorCentavos, 0);
  const saiu = gastos - estornos;
  return { entrouCentavos: entrou, saiuCentavos: saiu, sobrouCentavos: entrou - saiu };
}

/** Quanto saiu por categoria (estorno abate a própria categoria), do maior para o menor. */
export function gastosPorCategoria(ts: TransacaoMetrica[], mes: string): FatiaCategoria[] {
  const mapa = new Map<number | null, FatiaCategoria>();
  for (const t of doMes(ts, mes)) {
    if (!ehGasto(t) && !ehEstorno(t)) continue;
    const f = mapa.get(t.categoriaId) ?? {
      categoriaId: t.categoriaId,
      nome: t.categoriaNome ?? SEM_CATEGORIA.nome,
      cor: t.categoriaCor ?? SEM_CATEGORIA.cor,
      tipo: t.categoriaTipo,
      centavos: 0,
    };
    f.centavos -= t.valorCentavos;
    mapa.set(t.categoriaId, f);
  }
  return [...mapa.values()].filter((f) => f.centavos > 0).sort((a, b) => b.centavos - a.centavos);
}

/** Legenda da barra: as `max` maiores e o resto somado em "Outros" (junto com a categoria Outros, se houver). */
export function legenda(fatias: FatiaCategoria[], max = 5): FatiaCategoria[] {
  const semOutros = fatias.filter((f) => f.nome !== "Outros");
  const outrosCat = fatias.find((f) => f.nome === "Outros");
  if (fatias.length <= max + 1) return fatias;
  const topo = semOutros.slice(0, max);
  const resto = semOutros.slice(max).reduce((s, f) => s + f.centavos, 0) + (outrosCat?.centavos ?? 0);
  return [...topo, { categoriaId: outrosCat?.categoriaId ?? null, nome: "Outros", cor: outrosCat?.cor ?? COR_OUTROS, tipo: null, centavos: resto }];
}

/** Conta como custo fixo: categoria fixa ou gasto marcado como fixo. */
export const ehFixo = (t: Pick<TransacaoMetrica, "categoriaTipo" | "marcadoFixo">) => t.categoriaTipo === "fixo" || t.marcadoFixo === true;

/**
 * Fixo × variável × sem categoria. Agrupa por categoria e por "é fixo" (estorno abate o próprio grupo),
 * então um gasto marcado como fixo conta no fixo mesmo numa categoria variável.
 */
export function fixoVsVariavel(ts: TransacaoMetrica[], mes: string) {
  const grupos = new Map<string, { fixo: boolean; semCategoria: boolean; centavos: number }>();
  for (const t of doMes(ts, mes)) {
    if (!ehGasto(t) && !ehEstorno(t)) continue;
    const fixo = ehFixo(t);
    const chave = `${t.categoriaId}|${fixo}`;
    const g = grupos.get(chave) ?? { fixo, semCategoria: t.categoriaId === null, centavos: 0 };
    g.centavos -= t.valorCentavos;
    grupos.set(chave, g);
  }
  const r = { fixoCentavos: 0, variavelCentavos: 0, semCategoriaCentavos: 0 };
  for (const g of grupos.values()) {
    if (g.centavos <= 0) continue;
    if (g.fixo) r.fixoCentavos += g.centavos;
    else if (g.semCategoria) r.semCategoriaCentavos += g.centavos;
    else r.variavelCentavos += g.centavos;
  }
  return r;
}

/** Variação percentual inteira (arredondada). Sem base positiva para comparar, null. */
export function variacao(atual: number, anterior: number | null | undefined): number | null {
  if (anterior == null || anterior <= 0) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** Até 3 meses com dados, anteriores ou iguais a `mes`, do mais recente ao mais antigo. */
function ultimosMeses(ts: TransacaoMetrica[], mes: string, n = 3): string[] {
  return mesesComDados(ts).filter((m) => m <= mes).slice(0, n);
}

export type Reserva = {
  metaCentavos: number;
  /** meses × custo fixo médio (a meta automática), mesmo quando a meta foi digitada. */
  metaCalculadaCentavos: number;
  /** true quando a meta foi escrita pela pessoa (configuração), não calculada. */
  metaDigitada: boolean;
  atualCentavos: number;
  fixoMedioCentavos: number;
  pct: number; // 0–100
  blocos: number; // 0–10 (cada um = 10% da meta)
  faltamMeses: number | null; // no ritmo da sobra média; null se a sobra média não é positiva
};

/**
 * Meta = meses × média dos gastos fixos dos últimos 3 meses com dados.
 * `metaDigitada` (centavos) substitui esse cálculo quando a pessoa escreveu a meta.
 */
export function reserva(ts: TransacaoMetrica[], mes: string, mesesMeta: number, atualCentavos: number, metaDigitada: number | null = null): Reserva {
  const meses = ultimosMeses(ts, mes);
  const media = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0);
  const fixoMedio = media(meses.map((m) => fixoVsVariavel(ts, m).fixoCentavos));
  const metaCalculada = fixoMedio * mesesMeta;
  const meta = metaDigitada !== null && metaDigitada > 0 ? metaDigitada : metaCalculada;
  const sobraMedia = media(meses.map((m) => totaisDoMes(ts, m).sobrouCentavos));
  const pct = meta > 0 ? Math.min(100, Math.floor((atualCentavos / meta) * 100)) : 0;
  const falta = Math.max(0, meta - atualCentavos);
  return {
    metaCentavos: meta,
    metaCalculadaCentavos: metaCalculada,
    metaDigitada: metaDigitada !== null && metaDigitada > 0,
    atualCentavos,
    fixoMedioCentavos: fixoMedio,
    pct,
    blocos: Math.floor(pct / 10),
    faltamMeses: falta === 0 ? 0 : sobraMedia > 0 ? Math.ceil(falta / sobraMedia) : null,
  };
}

export type GastoDestaque = { data: string; descricao: string; cor: string; categoria: string; centavos: number };

export function maioresGastos(ts: TransacaoMetrica[], mes: string, n = 5): GastoDestaque[] {
  return doMes(ts, mes)
    .filter(ehGasto)
    .sort((a, b) => a.valorCentavos - b.valorCentavos)
    .slice(0, n)
    .map((t) => ({
      data: t.data,
      descricao: t.descricaoOriginal,
      cor: t.categoriaCor ?? SEM_CATEGORIA.cor,
      categoria: t.categoriaNome ?? SEM_CATEGORIA.nome,
      centavos: -t.valorCentavos,
    }));
}

export type Anomalia =
  | { tipo: "gasto"; descricao: string; data: string; categoria: string; centavos: number; mediaCentavos: number }
  | { tipo: "categoria"; categoria: string; centavos: number; mediaCentavos: number; variacaoPct: number };

/**
 * Fora do padrão:
 * - gasto acima de média + 2 desvios dos gastos da mesma categoria nos 3 meses anteriores (com 3+ gastos de histórico);
 * - categoria que subiu mais de 30% contra a média dos 3 meses anteriores com dados.
 */
export function anomalias(ts: TransacaoMetrica[], mes: string): Anomalia[] {
  const anteriores = mesesComDados(ts).filter((m) => m < mes).slice(0, 3);
  const r: Anomalia[] = [];

  const historico = new Map<number, number[]>();
  for (const m of anteriores)
    for (const t of doMes(ts, m))
      if (ehGasto(t) && t.categoriaId !== null) historico.set(t.categoriaId, [...(historico.get(t.categoriaId) ?? []), -t.valorCentavos]);

  for (const t of doMes(ts, mes)) {
    if (!ehGasto(t) || t.categoriaId === null) continue;
    const h = historico.get(t.categoriaId) ?? [];
    if (h.length < 3) continue;
    const media = h.reduce((s, x) => s + x, 0) / h.length;
    const dp = Math.sqrt(h.reduce((s, x) => s + (x - media) ** 2, 0) / h.length);
    if (-t.valorCentavos > media + 2 * dp) {
      r.push({ tipo: "gasto", descricao: t.descricaoOriginal, data: t.data, categoria: t.categoriaNome ?? "", centavos: -t.valorCentavos, mediaCentavos: Math.round(media) });
    }
  }

  if (anteriores.length > 0) {
    const atual = gastosPorCategoria(ts, mes);
    for (const f of atual) {
      if (f.categoriaId === null) continue;
      const media =
        anteriores.reduce((s, m) => s + (gastosPorCategoria(ts, m).find((x) => x.categoriaId === f.categoriaId)?.centavos ?? 0), 0) / anteriores.length;
      const v = variacao(f.centavos, media);
      if (v !== null && v > 30) r.push({ tipo: "categoria", categoria: f.nome, centavos: f.centavos, mediaCentavos: Math.round(media), variacaoPct: v });
    }
  }
  return r;
}

export type Recorrente = { descricao: string; categoria: string | null; valorMensalCentavos: number; valorAnualCentavos: number; meses: number };

/**
 * Recorrentes (assinaturas): mesma descrição normalizada, uma vez por mês, em 2+ meses diferentes,
 * com valores até 10% da mediana — e presente no mês ou no anterior (ainda ativa).
 * "Uma vez por mês" separa assinatura de hábito (vários iFood de valor parecido não são assinatura).
 */
export function recorrentes(ts: TransacaoMetrica[], mes: string): Recorrente[] {
  const porDescricao = new Map<string, TransacaoMetrica[]>();
  for (const t of ts) {
    if (t.ignorarNoTotal || !ehGasto(t) || t.mes > mes) continue;
    porDescricao.set(t.descricao, [...(porDescricao.get(t.descricao) ?? []), t]);
  }
  const r: Recorrente[] = [];
  for (const lista of porDescricao.values()) {
    const meses = new Set(lista.map((t) => t.mes));
    if (meses.size < 2 || lista.length !== meses.size) continue;
    if (!meses.has(mes) && !meses.has(mesAnterior(mes))) continue;
    const valores = lista.map((t) => -t.valorCentavos).sort((a, b) => a - b);
    const mediana = valores[Math.floor(valores.length / 2)];
    if (!valores.every((v) => Math.abs(v - mediana) <= mediana * 0.1)) continue;
    const ultimo = lista.reduce((u, t) => (t.data > u.data ? t : u));
    r.push({
      descricao: ultimo.descricaoOriginal,
      categoria: ultimo.categoriaNome,
      valorMensalCentavos: -ultimo.valorCentavos,
      valorAnualCentavos: -ultimo.valorCentavos * 12,
      meses: meses.size,
    });
  }
  return r.sort((a, b) => b.valorMensalCentavos - a.valorMensalCentavos);
}

export type ResumoMes = {
  mes: string;
  mesAnterior: string;
  temDados: boolean;
  totais: Totais;
  totaisMesAnterior: Totais | null;
  variacaoSobraPct: number | null;
  porCategoria: FatiaCategoria[];
  legenda: FatiaCategoria[];
  fixoVsVariavel: ReturnType<typeof fixoVsVariavel>;
  taxaPoupancaPct: number | null;
  reserva: Reserva;
  maioresGastos: GastoDestaque[];
  anomalias: Anomalia[];
  recorrentes: Recorrente[];
};

/** Tudo o que a aba Mês e o /api/resumo mostram. */
export function resumoDoMes(
  ts: TransacaoMetrica[],
  mes: string,
  cfg: { mesesReserva: number; reservaAtualCentavos: number; metaReservaCentavos?: number | null },
): ResumoMes {
  const totais = totaisDoMes(ts, mes);
  const anterior = mesAnterior(mes);
  const temAnterior = ts.some((t) => t.mes === anterior);
  const totaisAnt = temAnterior ? totaisDoMes(ts, anterior) : null;
  const porCategoria = gastosPorCategoria(ts, mes);
  return {
    mes,
    mesAnterior: anterior,
    temDados: ts.some((t) => t.mes === mes),
    totais,
    totaisMesAnterior: totaisAnt,
    variacaoSobraPct: totaisAnt ? variacao(totais.sobrouCentavos, totaisAnt.sobrouCentavos) : null,
    porCategoria,
    legenda: legenda(porCategoria),
    fixoVsVariavel: fixoVsVariavel(ts, mes),
    taxaPoupancaPct: totais.entrouCentavos > 0 ? Math.round((totais.sobrouCentavos / totais.entrouCentavos) * 100) : null,
    reserva: reserva(ts, mes, cfg.mesesReserva, cfg.reservaAtualCentavos, cfg.metaReservaCentavos ?? null),
    maioresGastos: maioresGastos(ts, mes),
    anomalias: anomalias(ts, mes),
    recorrentes: recorrentes(ts, mes),
  };
}
