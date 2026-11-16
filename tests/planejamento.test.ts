import { describe, expect, it } from "vitest";
import { comprometidoPorMes, detectarRecorrentes, projetarParcelas, projetarSaldo, totalDaFatura, type Recorrente } from "@/lib/planejamento";

const t = (p: Partial<Parameters<typeof projetarParcelas>[0][number]>) => ({
  data: "2026-11-05",
  mes: "2026-11",
  descricaoOriginal: "Loja Exemplo",
  valorCentavos: -1000,
  contaTipo: "cartao" as const,
  ignorarNoTotal: false,
  ...p,
});

describe("parcelas", () => {
  it("projetarParcelas: a parcela mais recente de cada compra projeta as que faltam", () => {
    const r = projetarParcelas([
      t({ descricaoOriginal: "Colchoes Exemplo - Parcela 3/5", mes: "2026-10", valorCentavos: -10000 }),
      t({ descricaoOriginal: "Colchoes Exemplo - Parcela 4/5", mes: "2026-11", valorCentavos: -10000 }),
      t({ descricaoOriginal: "Passagens Exemplo - Parcela 4/4", mes: "2026-11", valorCentavos: -5000 }), // acabou
      t({ descricaoOriginal: "Mercado Exemplo", valorCentavos: -3000 }),
      t({ descricaoOriginal: "Estorno - Parcela 1/2", valorCentavos: 500 }), // estorno não
    ]);
    expect(r).toEqual([{ mes: "2026-12", centavos: 10000 }]);
  });
  it("comprometidoPorMes: o banco tem preferência; meses sem nada no fim somem", () => {
    const banco = [
      { mes: "2026-12", centavos: 300 },
      { mes: "2026-12", centavos: 200 },
      { mes: "2027-02", centavos: 100 },
    ];
    expect(comprometidoPorMes(banco, [{ mes: "2026-12", centavos: 999 }], "2026-11")).toEqual([
      { mes: "2026-12", centavos: 500, parcelas: 2 },
      { mes: "2027-01", centavos: 0, parcelas: 0 },
      { mes: "2027-02", centavos: 100, parcelas: 1 },
    ]);
    expect(comprometidoPorMes([], [{ mes: "2026-12", centavos: 999 }], "2026-11")).toEqual([{ mes: "2026-12", centavos: 999, parcelas: 1 }]);
    expect(comprometidoPorMes([], [], "2026-11")).toEqual([]);
  });
});

describe("detectarRecorrentes", () => {
  const meses = ["2026-07", "2026-08", "2026-09", "2026-10"];
  it("mesmo trecho em 3 dos 4 meses, com valor parecido; marca se já caiu no mês de hoje", () => {
    const lista = [
      ...meses.map((m, i) => t({ mes: m, data: `${m}-12`, descricaoOriginal: "Netflix.com", valorCentavos: i === 3 ? -4590 : -4490 })),
      ...meses.slice(1).map((m) => t({ mes: m, data: `${m}-05`, descricaoOriginal: "Pagamento de boleto - ACADEMIA EXEMPLO", valorCentavos: -9990, contaTipo: "conta" })),
      t({ mes: "2026-11", data: "2026-11-05", descricaoOriginal: "Pagamento de boleto - ACADEMIA EXEMPLO", valorCentavos: -9990, contaTipo: "conta" }),
      // valor muda demais: não é assinatura
      ...meses.map((m, i) => t({ mes: m, descricaoOriginal: "Mercado Exemplo", valorCentavos: -(1000 + i * 3000) })),
      // só 2 meses
      ...meses.slice(2).map((m) => t({ mes: m, descricaoOriginal: "Spotify", valorCentavos: -2190 })),
      // parcela não é assinatura
      ...meses.map((m, i) => t({ mes: m, descricaoOriginal: `Colchoes - Parcela ${i + 1}/10`, valorCentavos: -10000 })),
      // fora dos totais (fatura, entre contas) e entradas
      ...meses.map((m) => t({ mes: m, descricaoOriginal: "Pagamento de fatura", valorCentavos: -300000, contaTipo: "conta", ignorarNoTotal: true })),
      ...meses.map((m) => t({ mes: m, descricaoOriginal: "Salario Exemplo", valorCentavos: 500000, contaTipo: "conta" })),
    ];
    const r = detectarRecorrentes(lista, "2026-11");
    expect(r.map((x) => [x.padrao, x.centavos, x.dia, x.contaTipo, x.meses, x.jaCaiu])).toEqual([
      ["ACADEMIA EXEMPLO", 9990, 5, "conta", 3, true],
      ["NETFLIX.COM", 4490, 12, "cartao", 4, false],
    ]);
  });
});

describe("projetarSaldo e totalDaFatura", () => {
  const rec = (p: Partial<Recorrente>): Recorrente => ({ padrao: "X", exemplo: "X", centavos: 1000, dia: 20, contaTipo: "conta", meses: 3, jaCaiu: false, ...p });
  it("saldo − fatura que ainda vence − cobranças da conta que ainda não caíram (não conta entradas)", () => {
    const r = projetarSaldo(
      200000,
      { vencimento: "2026-11-20", centavos: 80000, paga: false },
      [rec({ exemplo: "Aluguel", centavos: 50000, dia: 25 }), rec({ exemplo: "Já veio", jaCaiu: true }), rec({ exemplo: "Dia 3", dia: 3 }), rec({ exemplo: "Cartão", contaTipo: "cartao" })],
      "2026-11-16",
    );
    expect(r).toEqual({
      saldoHojeCentavos: 200000,
      faturaCentavos: 80000,
      faturaVencimento: "2026-11-20",
      aindaVaoCair: [{ exemplo: "Aluguel", centavos: 50000, dia: 25 }],
      projetadoCentavos: 70000,
    });
  });
  it("fatura já paga, já vencida ou de outro mês não desconta", () => {
    expect(projetarSaldo(1000, { vencimento: "2026-11-20", centavos: 500, paga: true }, [], "2026-11-16").projetadoCentavos).toBe(1000);
    expect(projetarSaldo(1000, { vencimento: "2026-11-06", centavos: 500, paga: false }, [], "2026-11-16").projetadoCentavos).toBe(1000);
    expect(projetarSaldo(1000, { vencimento: "2026-12-06", centavos: 500, paga: false }, [], "2026-11-16").projetadoCentavos).toBe(1000);
    expect(projetarSaldo(1000, null, [], "2026-11-16").faturaVencimento).toBeNull();
  });
  it("totalDaFatura: gastos − estornos do cartão no mês", () => {
    expect(totalDaFatura([t({ valorCentavos: -3000 }), t({ valorCentavos: 500 }), t({ valorCentavos: -100, contaTipo: "conta" }), t({ valorCentavos: -7, mes: "2026-10" })], "2026-11")).toBe(2500);
  });
});
