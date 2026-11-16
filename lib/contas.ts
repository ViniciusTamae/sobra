/**
 * "Nas suas contas" (aba Mês): saldo de cada conta corrente (vem do banco) e o que saiu dela no mês.
 * Puro: testado em tests/contas.test.ts. O saldo nunca é calculado aqui: é o número que o banco informa.
 */

export type SaldoConta = { banco: string; saldoCentavos: number | null; saldoEm: string | null };
export type LinhaConta = SaldoConta & { gastouNoMesCentavos: number };

type T = { mes: string; valorCentavos: number; contaTipo: "cartao" | "conta"; contaBanco?: string | null; ignorarNoTotal: boolean };

/**
 * Gasto da conta no mês, por banco: débito, Pix e boleto que são gasto.
 * Fora: cartão (tem a fatura), Dinheiro (sem banco), pagamento de fatura, aplicações e transferências entre suas contas.
 */
export function gastosDaContaPorBanco(lista: T[], mes: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of lista) {
    if (t.mes !== mes || t.contaTipo !== "conta" || !t.contaBanco || t.ignorarNoTotal || t.valorCentavos >= 0) continue;
    m.set(t.contaBanco, (m.get(t.contaBanco) ?? 0) - t.valorCentavos);
  }
  return m;
}

/** Junta saldos e gastos (uma linha por banco com conta sincronizada) e a soma dos saldos conhecidos. */
export function linhasDasContas(saldos: SaldoConta[], gastos: Map<string, number>): { linhas: LinhaConta[]; totalCentavos: number | null } {
  const linhas = saldos.map((s) => ({ ...s, gastouNoMesCentavos: gastos.get(s.banco) ?? 0 }));
  const conhecidos = linhas.filter((l) => l.saldoCentavos !== null);
  return { linhas, totalCentavos: conhecidos.length ? conhecidos.reduce((s, l) => s + l.saldoCentavos!, 0) : null };
}
