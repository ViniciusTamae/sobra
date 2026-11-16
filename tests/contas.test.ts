import { describe, expect, it } from "vitest";
import { gastosDaContaPorBanco, linhasDasContas } from "@/lib/contas";

const t = (p: Partial<Parameters<typeof gastosDaContaPorBanco>[0][number]>) => ({
  mes: "2026-11",
  valorCentavos: -1000,
  contaTipo: "conta" as const,
  contaBanco: "Nubank",
  ignorarNoTotal: false,
  ...p,
});

describe("gastosDaContaPorBanco", () => {
  it("soma só débito/Pix/boleto que é gasto, por banco e no mês pedido", () => {
    const m = gastosDaContaPorBanco(
      [
        t({}),
        t({ valorCentavos: -500, contaBanco: "Itaú" }),
        t({ valorCentavos: 3000 }), // entrada
        t({ valorCentavos: -9999, ignorarNoTotal: true }), // fatura, aplicação, entre contas
        t({ valorCentavos: -7000, contaTipo: "cartao" }), // cartão tem a fatura
        t({ valorCentavos: -200, contaBanco: null }), // Dinheiro
        t({ valorCentavos: -800, mes: "2026-10" }),
        t({ valorCentavos: -250 }),
      ],
      "2026-11",
    );
    expect([...m]).toEqual([
      ["Nubank", 1250],
      ["Itaú", 500],
    ]);
  });
});

describe("linhasDasContas", () => {
  it("uma linha por banco; o total soma só os saldos conhecidos", () => {
    const r = linhasDasContas(
      [
        { banco: "Itaú", saldoCentavos: 25000, saldoEm: "2026-11-16T09:00:00Z" },
        { banco: "Nubank", saldoCentavos: -1000, saldoEm: "2026-11-16T09:00:00Z" },
        { banco: "Inter", saldoCentavos: null, saldoEm: null },
      ],
      new Map([["Nubank", 4000]]),
    );
    expect(r.totalCentavos).toBe(24000);
    expect(r.linhas.map((l) => [l.banco, l.gastouNoMesCentavos])).toEqual([
      ["Itaú", 0],
      ["Nubank", 4000],
      ["Inter", 0],
    ]);
    expect(linhasDasContas([{ banco: "Inter", saldoCentavos: null, saldoEm: null }], new Map()).totalCentavos).toBeNull();
    expect(linhasDasContas([], new Map())).toEqual({ linhas: [], totalCentavos: null });
  });
});
