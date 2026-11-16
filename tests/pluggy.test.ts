import { describe, expect, it } from "vitest";
import {
  casarEntreFontes,
  centavosDe,
  converterTransacoes,
  dataSP,
  diaDoVencimento,
  diasAntes,
  distanciaDias,
  mesDaTransacao,
  segredoConfere,
  tipoDaConta,
  valorNoApp,
  vencimentoDaCompra,
  type TransacaoPluggy,
} from "@/lib/pluggy-mapa";

const tx = (p: Partial<TransacaoPluggy>): TransacaoPluggy => ({ id: "t1", description: "Loja Exemplo", amount: 10, date: "2026-11-10T00:00:00.000Z", ...p });

describe("tipoDaConta", () => {
  it("cartão, conta corrente e o resto fora", () => {
    expect(tipoDaConta({ id: "a", type: "CREDIT", subtype: "CREDIT_CARD" })).toBe("cartao");
    expect(tipoDaConta({ id: "a", type: "BANK", subtype: "CHECKING_ACCOUNT" })).toBe("conta");
    expect(tipoDaConta({ id: "a", type: "BANK" })).toBe("conta");
    expect(tipoDaConta({ id: "a", type: "BANK", subtype: "SAVINGS_ACCOUNT" })).toBeNull();
    expect(tipoDaConta({ id: "a", type: "INVESTMENT" })).toBeNull();
  });
});

describe("dataSP", () => {
  it("meia-noite de São Paulo (03:00 UTC, como o Nubank manda as compras) fica no mesmo dia", () => {
    expect(dataSP("2026-11-10T03:00:00.000Z")).toBe("2026-11-10");
  });
  it("meia-noite UTC exata é só a data (não volta um dia)", () => {
    expect(dataSP("2026-11-10T00:00:00.000Z")).toBe("2026-11-10");
    expect(dataSP("2026-11-10T00:00:00Z")).toBe("2026-11-10");
    expect(dataSP("2026-11-10")).toBe("2026-11-10");
  });
  it("com hora, converte para São Paulo (UTC−3)", () => {
    expect(dataSP("2026-11-10T02:30:00.000Z")).toBe("2026-11-09");
    expect(dataSP("2026-11-10T15:00:00.000Z")).toBe("2026-11-10");
  });
  it("data inválida dá erro", () => {
    expect(() => dataSP("ontem")).toThrow();
  });
});

describe("valores", () => {
  it("reais → centavos sem erro de float", () => {
    expect(centavosDe(55.9)).toBe(5590);
    expect(centavosDe(0.1 + 0.2)).toBe(30);
    expect(centavosDe(-1234.56)).toBe(-123456);
    expect(() => centavosDe(Number.NaN)).toThrow();
  });
  it("cartão: compra positiva vira gasto; pagamento/estorno negativo vira positivo", () => {
    expect(valorNoApp(tx({ amount: 55.9 }), "cartao")).toBe(-5590);
    expect(valorNoApp(tx({ amount: -20 }), "cartao")).toBe(2000);
  });
  it("conta: DEBIT sai, CREDIT entra (qualquer que seja o sinal)", () => {
    expect(valorNoApp(tx({ amount: 100, type: "DEBIT" }), "conta")).toBe(-10000);
    expect(valorNoApp(tx({ amount: -100, type: "DEBIT" }), "conta")).toBe(-10000);
    expect(valorNoApp(tx({ amount: -100, type: "CREDIT" }), "conta")).toBe(10000);
    expect(valorNoApp(tx({ amount: -100, type: null }), "conta")).toBe(-10000);
    // Compra em dólar: vale o valor em reais da fatura, não o da moeda da compra
    expect(valorNoApp(tx({ amount: 10, amountInAccountCurrency: 52.4, currencyCode: "USD" }), "cartao")).toBe(-5240);
    expect(valorNoApp(tx({ amount: 10, amountInAccountCurrency: null }), "cartao")).toBe(-1000);
  });
});

describe("fatura do cartão", () => {
  it("vencimentoDaCompra: antes do fechamento (7 dias antes) fica na fatura do mês; depois, na próxima", () => {
    expect(vencimentoDaCompra("2026-10-29", 6)).toBe("2026-11-06");
    expect(vencimentoDaCompra("2026-10-30", 6)).toBe("2026-12-06");
    expect(vencimentoDaCompra("2026-11-02", 6)).toBe("2026-12-06");
    expect(vencimentoDaCompra("2026-11-16", 6)).toBe("2026-12-06");
    expect(vencimentoDaCompra("2026-12-20", 6)).toBe("2027-01-06");
    expect(vencimentoDaCompra("2026-01-15", 31)).toBe("2026-01-31");
    expect(vencimentoDaCompra("2026-01-28", 31)).toBe("2026-02-28"); // fevereiro sem dia 31
  });
  it("diaDoVencimento: do balanceDueDate; sem ele, o mais comum nas faturas", () => {
    expect(diaDoVencimento("2026-11-06")).toBe(6);
    expect(diaDoVencimento(null, [{ id: "a", dueDate: "2026-01-06" }, { id: "b", dueDate: "2025-12-09" }, { id: "c", dueDate: "2026-02-06" }])).toBe(6);
    expect(diaDoVencimento(null, [])).toBeNull();
  });
});

describe("mesDaTransacao", () => {
  const faturas = new Map([["f1", "2026-12-06"]]);
  it("cartão: vencimento da fatura dela; sem fatura, pela data e o dia do vencimento; sem nada, o mês da compra", () => {
    expect(mesDaTransacao(tx({ creditCardMetadata: { billId: "f1" } }), "2026-11-10", "cartao", faturas, 6)).toBe("2026-12");
    // balanceDueDate pode ser a fatura que já fechou (06/11): a compra de 10/11 vai para dezembro
    expect(mesDaTransacao(tx({}), "2026-11-10", "cartao", faturas, 6)).toBe("2026-12");
    expect(mesDaTransacao(tx({ creditCardMetadata: { billId: "nao-tem" } }), "2026-11-10", "cartao", faturas, null)).toBe("2026-11");
  });
  it("conta: mês da data", () => {
    expect(mesDaTransacao(tx({}), "2026-11-10", "conta", faturas, 6)).toBe("2026-11");
  });
});

describe("datas", () => {
  it("diasAntes e distanciaDias", () => {
    expect(diasAntes("2026-03-01", 1)).toBe("2026-02-28");
    expect(diasAntes("2026-12-31", -1)).toBe("2027-01-01");
    expect(distanciaDias("2026-11-10", "2026-11-09")).toBe(1);
  });
});

describe("casarEntreFontes", () => {
  it("mesmo nome e valor casa até 3 dias; sem o mesmo nome, só até 1", () => {
    const r = casarEntreFontes(
      [
        { data: "2026-10-12", valorCentavos: -3000, nome: "FARMACIA EXEMPLO" },
        { data: "2026-10-12", valorCentavos: -700, nome: "PADARIA" },
        { data: "2026-10-12", valorCentavos: -900, nome: "LOJA" },
      ],
      [
        { id: 1, data: "2026-10-14", valorCentavos: -3000, nome: "FARMACIA EXEMPLO" },
        { id: 2, data: "2026-10-14", valorCentavos: -700, nome: "OUTRA" },
        { id: 3, data: "2026-10-16", valorCentavos: -900, nome: "LOJA" },
      ],
    );
    expect([...r]).toEqual([[0, 1]]);
  });
  it("mesmo valor e data a até 1 dia = mesma compra; valor diferente não casa", () => {
    const r = casarEntreFontes(
      [
        { data: "2026-11-10", valorCentavos: -1980 },
        { data: "2026-11-10", valorCentavos: -5000 },
        { data: "2026-11-15", valorCentavos: -700 },
      ],
      [
        { id: 7, data: "2026-11-11", valorCentavos: -1980 },
        { id: 8, data: "2026-11-10", valorCentavos: -5001 },
        { id: 9, data: "2026-11-13", valorCentavos: -700 },
      ],
    );
    expect([...r]).toEqual([[0, 7]]);
  });
  it("duas compras iguais no mesmo dia: cada existente casa com uma só", () => {
    const r = casarEntreFontes(
      [
        { data: "2026-11-10", valorCentavos: -1980 },
        { data: "2026-11-10", valorCentavos: -1980 },
      ],
      [{ id: 1, data: "2026-11-10", valorCentavos: -1980 }],
    );
    expect(r.size).toBe(1);
  });
  it("o par exato tem preferência sobre o de 1 dia de diferença", () => {
    const r = casarEntreFontes(
      [
        { data: "2026-11-10", valorCentavos: -1000 },
        { data: "2026-11-11", valorCentavos: -1000 },
      ],
      [
        { id: 1, data: "2026-11-11", valorCentavos: -1000 },
        { id: 2, data: "2026-11-10", valorCentavos: -1000 },
      ],
    );
    expect(r.get(0)).toBe(2);
    expect(r.get(1)).toBe(1);
  });
});

describe("segredoConfere", () => {
  const iguais = (a: string, b: string) => a === b;
  const s = "um-segredo-bem-longo-123";
  it("só Bearer com o segredo certo", () => {
    expect(segredoConfere(`Bearer ${s}`, s, iguais)).toBe(true);
    expect(segredoConfere(`Bearer outro`, s, iguais)).toBe(false);
    expect(segredoConfere(s, s, iguais)).toBe(false);
    expect(segredoConfere(null, s, iguais)).toBe(false);
  });
  it("sem segredo (ou curto demais) configurado, nada passa", () => {
    expect(segredoConfere("Bearer ", undefined, iguais)).toBe(false);
    expect(segredoConfere("Bearer curto", "curto", iguais)).toBe(false);
  });
});

describe("vários bancos", () => {
  const pix = (pagou: string, recebeu: string) => ({ payer: { documentNumber: { value: pagou } }, receiver: { documentNumber: { value: recebeu } } });
  it("ehEntreContas: mesmo CPF paga e recebe (com ou sem pontuação); outro CPF ou sem dado, não", async () => {
    const { ehEntreContas } = await import("@/lib/pluggy-mapa");
    expect(ehEntreContas(tx({ paymentData: pix("111.222.333-44", "11122233344") }))).toBe(true);
    expect(ehEntreContas(tx({ paymentData: pix("11122233344", "99988877766") }))).toBe(false);
    expect(ehEntreContas(tx({ paymentData: pix("", "") }))).toBe(false);
    expect(ehEntreContas(tx({}))).toBe(false);
  });
  it("transferência entre contas suas fica fora dos totais (só na conta corrente)", () => {
    const [saida] = converterTransacoes([tx({ description: "Pix enviado", amount: -300, type: "DEBIT", paymentData: pix("11122233344", "11122233344") })], "conta");
    expect(saida).toMatchObject({ valorCentavos: -30000, ignorarNoTotal: true, entreContas: true });
    const [outro] = converterTransacoes([tx({ description: "Pix enviado", amount: -300, type: "DEBIT", paymentData: pix("11122233344", "55566677788") })], "conta");
    expect(outro).toMatchObject({ ignorarNoTotal: false, entreContas: false });
  });
  it("nomeDoBanco", async () => {
    const { nomeDoBanco } = await import("@/lib/pluggy-mapa");
    expect(nomeDoBanco("Nu Pagamentos S.A. - Instituição de Pagamento")).toBe("Nubank");
    expect(nomeDoBanco("itau")).toBe("Itaú");
    expect(nomeDoBanco("Banco Itaú Unibanco")).toBe("Itaú");
    expect(nomeDoBanco("platinum", "Banco Inter")).toBe("Inter");
    expect(nomeDoBanco("platinum", null)).toBeNull();
  });
});
