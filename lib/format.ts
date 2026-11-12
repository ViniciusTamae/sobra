/** Formatação pt-BR. Dinheiro sempre chega em centavos inteiros; só aqui vira texto. */

const numero = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** 145000 → "1.450,00" (sem R$, para tabelas). Sempre o valor absoluto. */
export function valor(centavos: number): string {
  return numero.format(Math.abs(centavos) / 100);
}

/** 145000 → "R$ 1.450,00" */
export function reais(centavos: number): string {
  return `R$ ${valor(centavos)}`;
}

/** 481000 → "R$ 4.810" (números grandes, sem centavos) */
export function reaisInteiros(centavos: number): string {
  return `R$ ${inteiro.format(Math.round(Math.abs(centavos) / 100))}`;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

function partes(data: string) {
  const [a, m, d] = data.split("-").map(Number);
  return { a, m, d, semana: new Date(Date.UTC(a, m - 1, d)).getUTCDay() };
}

/** "2026-10-18" → "18/10" */
export function dataCurta(data: string): string {
  const { m, d } = partes(data);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** "2026-10-18" → "DOM, 18 OUT" */
export function diaComSemana(data: string): string {
  const { m, d, semana } = partes(data);
  return `${DIAS[semana]}, ${d} ${MESES[m - 1].slice(0, 3).toUpperCase()}`;
}

/** "2026-10" → "Outubro 2026" (ou "outubro" com curto) */
export function nomeMes(mes: string, curto = false): string {
  const [a, m] = mes.split("-").map(Number);
  const nome = MESES[m - 1];
  return curto ? nome : `${nome[0].toUpperCase()}${nome.slice(1)} ${a}`;
}

/** Hoje em São Paulo, AAAA-MM-DD. */
export function hojeSP(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

/** "1" gasto / "2" gastos */
export function plural(n: number, singular: string, pluralForma = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}
