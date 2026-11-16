/**
 * "Próximos meses" (aba Mês): parcelas já comprometidas, cobranças que se repetem e o saldo projetado.
 * Puro: testado em tests/planejamento.test.ts. Todos os números vêm daqui (nunca da IA).
 */
import { mesMais } from "@/lib/reserva";
import { descricaoCurta, normalizarPadrao, sugerirPadrao } from "@/lib/padrao";

type T = {
  data: string;
  mes: string;
  descricaoOriginal: string;
  valorCentavos: number;
  contaTipo: "cartao" | "conta";
  ignorarNoTotal: boolean;
};

export type MesComprometido = { mes: string; centavos: number; parcelas: number };

const PARCELA = /\s*-?\s*PARCELA\s+(\d+)\s*\/\s*(\d+)\s*$/i;

/**
 * Parcelas que vêm por arquivo ("Loja - Parcela 4/10"): a mais recente de cada compra projeta as que faltam,
 * uma por mês depois da fatura dela. Ex.: 4/10 em nov → 5/10 em dez … 10/10 em mai.
 */
export function projetarParcelas(lista: T[]): { mes: string; centavos: number }[] {
  const ultima = new Map<string, { n: number; total: number; mes: string; centavos: number }>();
  for (const t of lista) {
    if (t.contaTipo !== "cartao" || t.ignorarNoTotal || t.valorCentavos >= 0) continue;
    const m = t.descricaoOriginal.match(PARCELA);
    if (!m) continue;
    const n = Number(m[1]);
    const total = Number(m[2]);
    if (!(n >= 1 && total > n && total <= 48)) continue;
    const chave = `${t.descricaoOriginal.replace(PARCELA, "").trim().toUpperCase()}|${total}|${t.valorCentavos}`;
    const atual = ultima.get(chave);
    if (!atual || n > atual.n) ultima.set(chave, { n, total, mes: t.mes, centavos: -t.valorCentavos });
  }
  const saida: { mes: string; centavos: number }[] = [];
  for (const p of ultima.values()) for (let k = 1; k <= p.total - p.n; k++) saida.push({ mes: mesMais(p.mes, k), centavos: p.centavos });
  return saida;
}

/**
 * Quanto das próximas faturas (depois de `mesHoje`) já está comprometido, mês a mês (até `quantos` meses).
 * `doBanco`: parcelas futuras que o banco informou (exatas); sem elas, a projeção pelos arquivos.
 */
export function comprometidoPorMes(
  doBanco: { mes: string; centavos: number }[],
  projetadas: { mes: string; centavos: number }[],
  mesHoje: string,
  quantos = 6,
): MesComprometido[] {
  const fonte = doBanco.length > 0 ? doBanco : projetadas;
  const meses = Array.from({ length: quantos }, (_, i) => mesMais(mesHoje, i + 1));
  return meses
    .map((mes) => {
      const doMes = fonte.filter((p) => p.mes === mes);
      return { mes, centavos: doMes.reduce((s, p) => s + p.centavos, 0), parcelas: doMes.length };
    })
    .filter((m, i, todos) => m.centavos > 0 || todos.slice(i).some((x) => x.centavos > 0));
}

export type Recorrente = {
  padrao: string;
  exemplo: string;
  /** Valor típico (mediana), positivo. */
  centavos: number;
  /** Dia do mês em que costuma cair (mediana). */
  dia: number;
  contaTipo: "cartao" | "conta";
  /** Em quantos dos meses olhados apareceu. */
  meses: number;
  /** Já apareceu no mês de hoje. */
  jaCaiu: boolean;
};

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/**
 * Cobranças que se repetem: o mesmo trecho em pelo menos 3 dos 4 meses antes de `mesHoje`, com valor
 * parecido (todos a até 15% da mediana). Fora: entradas, fatura, aplicações e transferências entre suas contas.
 */
export function detectarRecorrentes(lista: T[], mesHoje: string): Recorrente[] {
  const olhados = [1, 2, 3, 4].map((k) => mesMais(mesHoje, -k));
  const grupos = new Map<string, { exemplo: string; contaTipo: "cartao" | "conta"; porMes: Map<string, { centavos: number; dia: number }>; hoje: boolean }>();
  for (const t of lista) {
    if (t.ignorarNoTotal || t.valorCentavos >= 0) continue;
    if (!olhados.includes(t.mes) && t.mes !== mesHoje) continue;
    const padrao = normalizarPadrao(sugerirPadrao(t.descricaoOriginal.replace(PARCELA, "")));
    if (!padrao || PARCELA.test(t.descricaoOriginal)) continue; // parcela não é assinatura
    const chave = `${t.contaTipo}|${padrao}`;
    let g = grupos.get(chave);
    if (!g) {
      g = { exemplo: descricaoCurta(t.descricaoOriginal).replace(/^Débito · /, ""), contaTipo: t.contaTipo, porMes: new Map(), hoje: false };
      grupos.set(chave, g);
    }
    if (t.mes === mesHoje) {
      g.hoje = true;
      continue;
    }
    const atual = g.porMes.get(t.mes);
    // Duas no mesmo mês: soma (ex.: duas mensalidades) — conta como um mês só
    g.porMes.set(t.mes, { centavos: (atual?.centavos ?? 0) - t.valorCentavos, dia: atual?.dia ?? Number(t.data.slice(8, 10)) });
  }
  const saida: Recorrente[] = [];
  for (const [chave, g] of grupos) {
    const valores = [...g.porMes.values()];
    if (valores.length < 3) continue;
    const tipico = mediana(valores.map((v) => v.centavos));
    if (!valores.every((v) => Math.abs(v.centavos - tipico) <= tipico * 0.15)) continue;
    saida.push({
      padrao: chave.split("|")[1],
      exemplo: g.exemplo,
      centavos: tipico,
      dia: mediana(valores.map((v) => v.dia)),
      contaTipo: g.contaTipo,
      meses: valores.length,
      jaCaiu: g.hoje,
    });
  }
  return saida.sort((a, b) => b.centavos - a.centavos);
}

export type SaldoProjetado = {
  saldoHojeCentavos: number;
  /** Fatura do cartão que ainda vence neste mês (positivo), ou 0. */
  faturaCentavos: number;
  faturaVencimento: string | null;
  /** Cobranças da conta que costumam cair até o fim do mês e ainda não caíram (positivo). */
  aindaVaoCair: { exemplo: string; centavos: number; dia: number }[];
  projetadoCentavos: number;
};

/**
 * Saldo das contas no fim do mês, conservador: saldo de hoje − fatura que ainda vence − cobranças da conta
 * que ainda não caíram. Não conta entradas esperadas (salário etc.).
 */
export function projetarSaldo(
  saldoHojeCentavos: number,
  fatura: { vencimento: string; centavos: number; paga: boolean } | null,
  recorrentes: Recorrente[],
  hoje: string,
): SaldoProjetado {
  const diaHoje = Number(hoje.slice(8, 10));
  const faturaConta = fatura && !fatura.paga && fatura.vencimento >= hoje && fatura.vencimento.slice(0, 7) === hoje.slice(0, 7) ? fatura.centavos : 0;
  const aindaVaoCair = recorrentes
    .filter((r) => r.contaTipo === "conta" && !r.jaCaiu && r.dia >= diaHoje)
    .map((r) => ({ exemplo: r.exemplo, centavos: r.centavos, dia: r.dia }))
    .sort((a, b) => a.dia - b.dia);
  const somaCair = aindaVaoCair.reduce((s, r) => s + r.centavos, 0);
  return {
    saldoHojeCentavos,
    faturaCentavos: faturaConta,
    faturaVencimento: faturaConta > 0 ? fatura!.vencimento : null,
    aindaVaoCair,
    projetadoCentavos: saldoHojeCentavos - faturaConta - somaCair,
  };
}

/** Total da fatura do cartão de um mês (gastos − estornos), positivo. */
export function totalDaFatura(lista: T[], mes: string): number {
  return lista
    .filter((t) => t.contaTipo === "cartao" && t.mes === mes && !t.ignorarNoTotal)
    .reduce((s, t) => s - t.valorCentavos, 0);
}
