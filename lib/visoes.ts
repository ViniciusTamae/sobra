import { ehMovimentoInvestimento } from "@/lib/parse/normalize";

/**
 * As três visões da aba Gastos. Funções puras sobre transações já decifradas.
 *
 * - gastos:   só saídas (e estornos do cartão, que abatem gasto). Filtro por conta: cartão ou conta.
 * - entradas: dinheiro que entrou na conta (salário, Pix recebido). Sem resgates e sem pagamento de fatura.
 * - extrato:  tudo o que passou pelas contas do banco (Nubank, Itaú…), em ordem — inclusive aplicações, resgates e o pagamento
 *             da fatura (que ficam fora dos totais de gasto/renda, mas aparecem aqui).
 */

export type Visao = "gastos" | "entradas" | "extrato";
export const VISOES: Visao[] = ["gastos", "entradas", "extrato"];
export type FiltroConta = "cartao" | "conta";

export type TransacaoVisao = {
  data: string;
  descricaoOriginal: string;
  valorCentavos: number;
  contaTipo: "cartao" | "conta";
  contaNome: string;
  /** "Nubank", "Itaú"… (null/ausente: Dinheiro ou dado antigo). */
  contaBanco?: string | null;
  /** Transferência entre contas suas: fica fora dos totais e o extrato mostra à parte. */
  entreContas?: boolean;
  categoriaId: number | null;
  ignorarNoTotal: boolean;
};

/** Bancos com movimento na lista (para o filtro "Todos · Nubank · Itaú"), na ordem em que aparecem. */
export function bancosDa(lista: Pick<TransacaoVisao, "contaBanco">[]): string[] {
  return [...new Set(lista.map((t) => t.contaBanco).filter((b): b is string => Boolean(b)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Só as linhas do banco pedido (sem banco: todas). */
export function doBanco<T extends Pick<TransacaoVisao, "contaBanco">>(lista: T[], banco?: string): T[] {
  return banco ? lista.filter((t) => t.contaBanco === banco) : lista;
}

/** "Cartão", "Conta Itaú", "Dinheiro"… (com o banco quando há mais de um). */
export function rotuloConta(t: Pick<TransacaoVisao, "contaTipo" | "contaNome" | "contaBanco">, variosBancos: boolean): string {
  if (t.contaNome === "Dinheiro") return "Dinheiro";
  const base = t.contaTipo === "cartao" ? "Cartão" : "Conta";
  return variosBancos && t.contaBanco ? `${base} ${t.contaBanco}` : base;
}

/** "Dinheiro" (gastos em espécie lançados à mão) é do tipo conta, mas não faz parte do extrato do banco. */
const ehContaDoBanco = (t: TransacaoVisao) => t.contaTipo === "conta" && t.contaNome !== "Dinheiro";

export function filtrarVisao<T extends TransacaoVisao>(lista: T[], visao: Visao, conta?: FiltroConta): T[] {
  if (visao === "entradas") return lista.filter((t) => !t.ignorarNoTotal && t.valorCentavos > 0 && t.contaTipo === "conta");
  if (visao === "extrato") return lista.filter(ehContaDoBanco);
  // gastos: saídas + estornos do cartão (positivo no cartão abate o gasto)
  return lista.filter(
    (t) =>
      !t.ignorarNoTotal &&
      (t.valorCentavos < 0 || t.contaTipo === "cartao") &&
      (!conta || t.contaTipo === conta),
  );
}

export type ResumoExtrato = {
  entrouCentavos: number; // salário, Pix recebido…
  gastouCentavos: number; // saídas que são gasto (positivo)
  aplicadoCentavos: number; // foi para o investimento/reserva (positivo)
  resgatadoCentavos: number; // voltou do investimento/reserva (positivo)
  faturaPagaCentavos: number; // pagamento da fatura do cartão (positivo)
  entreContasCentavos: number; // transferências entre contas suas: o que entrou − o que saiu (0 com todas as contas)
  saldoCentavos: number; // soma de tudo: quanto a conta subiu (+) ou desceu (−) no período
};

export function resumirExtrato(lista: TransacaoVisao[]): ResumoExtrato {
  const r: ResumoExtrato = { entrouCentavos: 0, gastouCentavos: 0, aplicadoCentavos: 0, resgatadoCentavos: 0, faturaPagaCentavos: 0, entreContasCentavos: 0, saldoCentavos: 0 };
  for (const t of lista.filter(ehContaDoBanco)) {
    r.saldoCentavos += t.valorCentavos;
    if (t.entreContas) r.entreContasCentavos += t.valorCentavos;
    else if (t.ignorarNoTotal) {
      if (ehMovimentoInvestimento(t.descricaoOriginal)) {
        if (t.valorCentavos < 0) r.aplicadoCentavos -= t.valorCentavos;
        else r.resgatadoCentavos += t.valorCentavos;
      } else if (t.valorCentavos < 0) r.faturaPagaCentavos -= t.valorCentavos;
    } else if (t.valorCentavos > 0) r.entrouCentavos += t.valorCentavos;
    else r.gastouCentavos -= t.valorCentavos;
  }
  return r;
}

/** Tipo de cada linha do extrato, para a etiqueta. */
export function tipoNoExtrato(t: TransacaoVisao): "entrada" | "gasto" | "aplicacao" | "resgate" | "fatura" | "entre_contas" {
  if (t.entreContas) return "entre_contas";
  if (t.ignorarNoTotal) {
    if (ehMovimentoInvestimento(t.descricaoOriginal)) return t.valorCentavos < 0 ? "aplicacao" : "resgate";
    return "fatura";
  }
  return t.valorCentavos > 0 ? "entrada" : "gasto";
}

/** Total de entradas (positivo). */
export function totalEntradas(lista: TransacaoVisao[]): number {
  return filtrarVisao(lista, "entradas").reduce((s, t) => s + t.valorCentavos, 0);
}
