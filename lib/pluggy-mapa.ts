/**
 * Funções puras da sincronização: o que vem do Pluggy → formato do import (lib/parse/tipos.ts).
 * Sem rede e sem banco (testadas em tests/pluggy.test.ts).
 *
 * Convenções do Pluggy (docs.pluggy.ai):
 * - cartão: valor positivo = compra; negativo = pagamento/estorno;
 * - conta: type DEBIT = saída, CREDIT = entrada;
 * - date em ISO UTC; meia-noite exata em UTC é só a data (sem hora) e não muda de dia.
 */
import { ehMovimentoInvestimento } from "@/lib/parse/normalize";
import type { TransacaoLida } from "@/lib/parse/tipos";

export type ContaPluggy = {
  id: string;
  name?: string | null;
  marketingName?: string | null;
  /** Saldo (conta corrente) ou fatura em aberto (cartão), em reais. */
  balance?: number | null;
  type: "BANK" | "CREDIT" | string;
  subtype?: string | null;
  creditData?: { balanceDueDate?: string | null } | null;
};

export type TransacaoPluggy = {
  id: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  /** Compra em outra moeda (ex.: dólar): `amount` vem na moeda da compra; este é o valor em reais na fatura. */
  amountInAccountCurrency?: number | null;
  currencyCode?: string | null;
  date: string;
  type?: "DEBIT" | "CREDIT" | string | null;
  status?: "PENDING" | "POSTED" | string | null;
  creditCardMetadata?: { billId?: string | null } | null;
  operationType?: string | null;
  paymentData?: {
    payer?: { documentNumber?: { value?: string | null } | null } | null;
    receiver?: { documentNumber?: { value?: string | null } | null } | null;
  } | null;
};

export type FaturaPluggy = { id: string; dueDate: string };

/** Transação lida + mês em que conta (cartão: mês do vencimento da fatura) + se é entre contas suas. */
export type TransacaoSincronizada = TransacaoLida & { mesReferencia: string; entreContas: boolean };

const PAGAMENTO_FATURA = /PAGAMENTO (RECEBIDO|DE FATURA)/i;

/**
 * Transferência entre contas suas: o mesmo CPF/CNPJ paga e recebe (ex.: Pix do Nubank para o Itaú).
 * O documento só é comparado aqui; nunca sai desta função nem é gravado.
 */
export function ehEntreContas(t: TransacaoPluggy): boolean {
  const doc = (x?: { documentNumber?: { value?: string | null } | null } | null) => (x?.documentNumber?.value ?? "").replace(/\D/g, "");
  const pagou = doc(t.paymentData?.payer);
  return pagou.length >= 11 && pagou === doc(t.paymentData?.receiver);
}

const BANCOS: [RegExp, string][] = [
  [/\bNU\b|NUBANK|NU PAGAMENTOS/, "Nubank"],
  [/ITAU/, "Itaú"],
  [/\bINTER\b/, "Inter"],
  [/BRADESCO/, "Bradesco"],
  [/SANTANDER/, "Santander"],
  [/BANCO DO BRASIL|^BB\b/, "Banco do Brasil"],
  [/CAIXA/, "Caixa"],
  [/C6/, "C6"],
  [/PICPAY/, "PicPay"],
  [/MERCADO PAGO/, "Mercado Pago"],
];

/** Nome curto do banco a partir do nome da conta no Pluggy ("Nu Pagamentos S.A. …" → "Nubank", "itau" → "Itaú"). */
export function nomeDoBanco(...nomes: (string | null | undefined)[]): string | null {
  for (const n of nomes) {
    if (!n) continue;
    const d = n.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();
    for (const [re, nome] of BANCOS) if (re.test(d)) return nome;
  }
  return null;
}

/** Cartão, conta corrente ou nada (poupança e outros ficam de fora: o app não tem onde pôr). */
export function tipoDaConta(c: ContaPluggy): "cartao" | "conta" | null {
  if (c.type === "CREDIT") return "cartao";
  if (c.type === "BANK" && (c.subtype ?? "CHECKING_ACCOUNT") === "CHECKING_ACCOUNT") return "conta";
  return null;
}

/** ISO do Pluggy → AAAA-MM-DD no horário de São Paulo. Meia-noite UTC exata = data pura. */
export function dataSP(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) || /T00:00:00(\.0+)?Z$/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Data inválida: "${iso}"`);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

/** Reais (número do Pluggy) → centavos inteiros, sem erro de float. */
export function centavosDe(valor: number): number {
  if (!Number.isFinite(valor)) throw new Error(`Valor inválido: ${valor}`);
  return Math.round(valor * 100);
}

/**
 * Valor com o sinal do app: negativo = gasto/saída, positivo = entrada/estorno.
 * Compra em outra moeda: o valor em reais (amountInAccountCurrency), não o da moeda da compra.
 */
export function valorNoApp(t: TransacaoPluggy, tipo: "cartao" | "conta"): number {
  const emReais = typeof t.amountInAccountCurrency === "number" && Number.isFinite(t.amountInAccountCurrency) && t.amountInAccountCurrency !== 0;
  const c = centavosDe(emReais ? t.amountInAccountCurrency! : t.amount);
  if (tipo === "cartao") return -c;
  if (t.type === "DEBIT") return -Math.abs(c);
  if (t.type === "CREDIT") return Math.abs(c);
  return c;
}

/** O Nubank fecha a fatura 7 dias antes do vencimento: compra a partir do fechamento vai para a próxima. */
export const DIAS_FECHAMENTO = 7;

/** Dia do vencimento do cartão: o de balanceDueDate; sem ele, o mais comum entre as faturas. */
export function diaDoVencimento(balanceDueDate: string | null | undefined, faturas: FaturaPluggy[] = []): number | null {
  if (balanceDueDate) return Number(dataSP(balanceDueDate).slice(8, 10));
  const conta = new Map<number, number>();
  for (const f of faturas) {
    const d = Number(dataSP(f.dueDate).slice(8, 10));
    conta.set(d, (conta.get(d) ?? 0) + 1);
  }
  let melhor: number | null = null;
  for (const [d, n] of conta) if (melhor === null || n > conta.get(melhor)!) melhor = d;
  return melhor;
}

/** Dia `dia` do mês (1–12), ou o último dia quando o mês é mais curto. */
export function dataNoMes(ano: number, mes: number, dia: number): string {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes 1–12
  const d = new Date(Date.UTC(ano, mes - 1, Math.min(dia, ultimo)));
  return d.toISOString().slice(0, 10);
}

/**
 * Vencimento da fatura em que cai uma compra feita em `data` (AAAA-MM-DD), com vencimento todo dia `dia`.
 * Ex. (vence dia 6, fecha dia 30/31): compra 29/10 → 06/11; compra 02/11 → 06/12.
 * O balanceDueDate do Pluggy pode ser o da fatura que acabou de fechar; por isso o cálculo é pela data.
 */
export function vencimentoDaCompra(data: string, dia: number): string {
  let ano = Number(data.slice(0, 4));
  let mes = Number(data.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const venc = dataNoMes(ano, mes, dia);
    if (data < diasAntes(venc, DIAS_FECHAMENTO)) return venc;
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  return dataNoMes(ano, mes, dia);
}

/**
 * Mês em que a transação conta. Cartão: vencimento da fatura dela (billId); sem fatura conhecida,
 * a fatura calculada pela data da compra e o dia do vencimento; sem nada disso, o mês da compra.
 * Conta: o mês da data.
 */
export function mesDaTransacao(
  t: TransacaoPluggy,
  data: string,
  tipo: "cartao" | "conta",
  faturas: Map<string, string>,
  diaVencimento: number | null,
): string {
  if (tipo !== "cartao") return data.slice(0, 7);
  const billId = t.creditCardMetadata?.billId;
  const venc = (billId && faturas.get(billId)) || (diaVencimento ? vencimentoDaCompra(data, diaVencimento) : null);
  return (venc ?? data).slice(0, 7);
}

/** Converte as transações de uma conta do Pluggy. Linhas sem descrição ou com valor zero ficam de fora. */
export function converterTransacoes(
  lista: TransacaoPluggy[],
  tipo: "cartao" | "conta",
  faturas: FaturaPluggy[] = [],
  diaVencimento: number | null = null,
): TransacaoSincronizada[] {
  const venc = new Map(faturas.map((f) => [f.id, dataSP(f.dueDate)]));
  const saida: TransacaoSincronizada[] = [];
  for (const t of lista) {
    const descricao = (t.descriptionRaw || t.description || "").trim().slice(0, 300);
    const valor = valorNoApp(t, tipo);
    if (!descricao || valor === 0) continue;
    const data = dataSP(t.date);
    const entreContas = tipo === "conta" && ehEntreContas(t);
    saida.push({
      data,
      descricaoOriginal: descricao,
      valorCentavos: valor,
      idExterno: `pluggy:${t.id}`.slice(0, 120),
      ignorarNoTotal: entreContas || PAGAMENTO_FATURA.test(descricao) || (tipo === "conta" && ehMovimentoInvestimento(descricao)),
      mesReferencia: mesDaTransacao(t, data, tipo, venc, diaVencimento),
      entreContas,
    });
  }
  return saida;
}

/** AAAA-MM-DD menos N dias. */
export function diasAntes(data: string, n: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Distância em dias entre duas datas AAAA-MM-DD. */
export function distanciaDias(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
}

/** `nome` = trecho da regra (nomeParaComparar): permite casar mesmo valor com até 3 dias de diferença. */
export type LinhaExistente = { id: number; data: string; valorCentavos: number; nome?: string };

/**
 * Até quantos dias de diferença o mesmo valor casa quando o nome também é o mesmo: o banco às vezes usa a data da
 * compra e a fatura a do lançamento (compra em dólar chega a lançar 4 dias depois).
 */
export const DIAS_MESMO_NOME = 5;

/**
 * Casamento entre fontes (CSV/OFX ↔ Pluggy): a mesma compra vem com ids e às vezes descrições diferentes.
 * Mesma conta + mesmo valor + data a até 1 dia = mesmo gasto; com o mesmo nome, até DIAS_MESMO_NOME dias
 * (o banco às vezes usa a data da compra e o arquivo a do lançamento). Cada linha existente casa com uma só
 * nova (duas corridas iguais no mesmo dia continuam sendo duas). Devolve índice da nova → id da que já existe.
 */
export function casarEntreFontes(
  novas: (Pick<TransacaoLida, "data" | "valorCentavos"> & { nome?: string })[],
  existentes: LinhaExistente[],
): Map<number, number> {
  const usadas = new Set<number>();
  const casadas = new Map<number, number>();
  // Do mais perto ao mais longe (evita roubar o par exato de outra linha); de 2 dias em diante, só com o mesmo nome.
  for (let tolerancia = 0; tolerancia <= DIAS_MESMO_NOME; tolerancia++) {
    novas.forEach((n, i) => {
      if (casadas.has(i)) return;
      const par = existentes.find(
        (e) =>
          !usadas.has(e.id) &&
          e.valorCentavos === n.valorCentavos &&
          distanciaDias(e.data, n.data) === tolerancia &&
          (tolerancia <= 1 || (Boolean(n.nome) && n.nome === e.nome)),
      );
      if (par) {
        usadas.add(par.id);
        casadas.set(i, par.id);
      }
    });
  }
  return casadas;
}

/** Segredo do cron comparado sem vazar tempo; sem segredo configurado, nada passa. */
export function segredoConfere(cabecalho: string | null, segredo: string | undefined, iguais: (a: string, b: string) => boolean): boolean {
  if (!segredo || segredo.length < 16 || !cabecalho) return false;
  const m = cabecalho.match(/^Bearer (.+)$/);
  return Boolean(m) && iguais(m![1], segredo);
}
