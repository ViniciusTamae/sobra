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
  type: "BANK" | "CREDIT" | string;
  subtype?: string | null;
  creditData?: { balanceDueDate?: string | null } | null;
};

export type TransacaoPluggy = {
  id: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  date: string;
  type?: "DEBIT" | "CREDIT" | string | null;
  status?: "PENDING" | "POSTED" | string | null;
  creditCardMetadata?: { billId?: string | null } | null;
};

export type FaturaPluggy = { id: string; dueDate: string };

/** Transação lida + mês em que conta (cartão: mês do vencimento da fatura). */
export type TransacaoSincronizada = TransacaoLida & { mesReferencia: string };

const PAGAMENTO_FATURA = /PAGAMENTO (RECEBIDO|DE FATURA)/i;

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

/** Valor com o sinal do app: negativo = gasto/saída, positivo = entrada/estorno. */
export function valorNoApp(t: TransacaoPluggy, tipo: "cartao" | "conta"): number {
  const c = centavosDe(t.amount);
  if (tipo === "cartao") return -c;
  if (t.type === "DEBIT") return -Math.abs(c);
  if (t.type === "CREDIT") return Math.abs(c);
  return c;
}

/**
 * Mês em que a transação conta. Cartão: vencimento da fatura dela (billId); sem fatura fechada,
 * a fatura aberta (balanceDueDate); sem nenhuma das duas, o mês da compra. Conta: o mês da data.
 */
export function mesDaTransacao(
  t: TransacaoPluggy,
  data: string,
  tipo: "cartao" | "conta",
  faturas: Map<string, string>,
  vencimentoAberta: string | null,
): string {
  if (tipo !== "cartao") return data.slice(0, 7);
  const billId = t.creditCardMetadata?.billId;
  const venc = (billId && faturas.get(billId)) || vencimentoAberta;
  return (venc ?? data).slice(0, 7);
}

/** Converte as transações de uma conta do Pluggy. Linhas sem descrição ou com valor zero ficam de fora. */
export function converterTransacoes(
  lista: TransacaoPluggy[],
  tipo: "cartao" | "conta",
  faturas: FaturaPluggy[] = [],
  vencimentoAberta: string | null = null,
): TransacaoSincronizada[] {
  const venc = new Map(faturas.map((f) => [f.id, dataSP(f.dueDate)]));
  const aberta = vencimentoAberta ? dataSP(vencimentoAberta) : null;
  const saida: TransacaoSincronizada[] = [];
  for (const t of lista) {
    const descricao = (t.descriptionRaw || t.description || "").trim().slice(0, 300);
    const valor = valorNoApp(t, tipo);
    if (!descricao || valor === 0) continue;
    const data = dataSP(t.date);
    saida.push({
      data,
      descricaoOriginal: descricao,
      valorCentavos: valor,
      idExterno: `pluggy:${t.id}`.slice(0, 120),
      ignorarNoTotal: PAGAMENTO_FATURA.test(descricao) || (tipo === "conta" && ehMovimentoInvestimento(descricao)),
      mesReferencia: mesDaTransacao(t, data, tipo, venc, aberta),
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

export type LinhaExistente = { id: number; data: string; valorCentavos: number };

/**
 * Casamento entre fontes (CSV/OFX ↔ Pluggy): a mesma compra vem com ids e às vezes descrições diferentes.
 * Mesma conta + mesmo valor + data a até 1 dia = mesmo gasto. Cada linha existente casa com uma só nova
 * (duas corridas iguais no mesmo dia continuam sendo duas). Devolve índice da nova → id da que já existe.
 */
export function casarEntreFontes(novas: Pick<TransacaoLida, "data" | "valorCentavos">[], existentes: LinhaExistente[]): Map<number, number> {
  const usadas = new Set<number>();
  const casadas = new Map<number, number>();
  // Primeiro as de mesma data, depois as de 1 dia de diferença (evita roubar o par exato de outra linha).
  for (const tolerancia of [0, 1]) {
    novas.forEach((n, i) => {
      if (casadas.has(i)) return;
      const par = existentes.find(
        (e) => !usadas.has(e.id) && e.valorCentavos === n.valorCentavos && distanciaDias(e.data, n.data) <= tolerancia,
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
