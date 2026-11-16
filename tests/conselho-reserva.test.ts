import { describe, expect, it } from "vitest";
import { calcularCortes, conselhoDoApp, montarContextoReserva, type BaseReserva } from "@/lib/conselho-reserva";

const base: BaseReserva = { guardadoCentavos: 300000, metaCentavos: 1500000, faltaCentavos: 1200000, ritmoMensalCentavos: 100000, mesHoje: "2026-11" };
const cats = [
  { categoria: "Delivery", mediaMensalCentavos: 50000, tipo: "variavel" as const },
  { categoria: "Lazer", mediaMensalCentavos: 30000, tipo: "variavel" as const },
  { categoria: "Moradia", mediaMensalCentavos: 200000, tipo: "fixo" as const },
];

describe("calcularCortes", () => {
  it("20% das maiores variáveis, com a nova data da meta e quantos meses antes", () => {
    // sem corte: 12 meses (nov/2027); Delivery +100/mês → 1.100/mês → 11 meses (out/2027)
    expect(calcularCortes(base, cats)).toEqual([
      { categoria: "Delivery", mediaMensalCentavos: 50000, porMesCentavos: 10000, metaChegaEm: "out/2027", mesesAMenos: 1 },
      { categoria: "Lazer", mediaMensalCentavos: 30000, porMesCentavos: 6000, metaChegaEm: "nov/2027", mesesAMenos: 0 }, // 12.000 ÷ 1.060 ainda são 12 meses
    ]);
  });
  it("sem sobra hoje: o corte sozinho define a data (e não há 'meses antes')", () => {
    const [c] = calcularCortes({ ...base, ritmoMensalCentavos: -5000 }, cats);
    expect(c).toMatchObject({ porMesCentavos: 10000, metaChegaEm: "nov/2036", mesesAMenos: null });
  });
});

describe("contexto", () => {
  it("o contexto tem só números do app e nunca o nome de quem recebe Pix", () => {
    const ctx = montarContextoReserva(base, cats, [
      { descricaoOriginal: "Pix para Fulana de Tal", centavos: 80000 },
      { descricaoOriginal: "Netflix.com", centavos: 4490 },
    ]);
    expect(JSON.stringify(ctx)).not.toContain("Fulana");
    expect(ctx.cobrancas_todo_mes).toEqual([
      { descricao: "Pix/transferência para pessoa", por_mes: 800 },
      { descricao: "NETFLIX.COM", por_mes: 44.9 },
    ]);
    expect(ctx).toMatchObject({ guardado: 3000, meta: 15000, falta: 12000, guarda_por_mes_hoje: 1000, meta_chega_em: "nov/2027", meses_ate_a_meta: 12, anos: [2027] });
  });
});

describe("conselhoDoApp", () => {
  it("usa só os números calculados", () => {
    expect(conselhoDoApp(base, calcularCortes(base, cats))).toBe(
      "Delivery está em R$ 500,00 por mês. Cortando 20% (R$ 100,00 por mês) e guardando essa diferença, a meta chega em out/2027 (1 mês antes). Depois, Lazer: cortar 20% guarda mais R$ 60,00 por mês.",
    );
  });
  it("sem meta, meta batida ou sem gastos variáveis", () => {
    expect(conselhoDoApp({ ...base, metaCentavos: 0 }, [])).toMatch(/Defina a meta/);
    expect(conselhoDoApp({ ...base, faltaCentavos: 0 }, [])).toMatch(/já foi batida/);
    expect(conselhoDoApp(base, [])).toMatch(/Ainda não há gastos variáveis/);
  });
});
