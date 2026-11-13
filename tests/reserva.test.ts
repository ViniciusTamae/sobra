import { describe, expect, it } from "vitest";
import type { TransacaoMetrica } from "@/lib/metrics";
import {
  amostrarSerie,
  detalhePosicao,
  mesAno,
  milCurto,
  preenchimentoBlocos,
  projetar,
  reaisTruncados,
  resumoReserva,
  ritmoMensal,
  simular,
  type Posicao,
} from "@/lib/reserva";

// Números fictícios (nada de dado real no repositório).
const pos = (p: Partial<Posicao> & Pick<Posicao, "id" | "status" | "saldoCentavos">): Posicao => ({
  nome: `Aplicação ${p.id}`,
  instituicao: "Banco Exemplo",
  liquidez: p.status === "a_aplicar" ? "conta_corrente" : "imediata",
  cor: "#4E7D4D",
  ordem: p.id,
  recebeExtrato: false,
  ...p,
});
const POSICOES = [
  pos({ id: 1, status: "aplicado", saldoCentavos: 200000 }),
  pos({ id: 2, status: "aplicado", saldoCentavos: 100000, liquidez: "d1" }),
  pos({ id: 3, status: "a_aplicar", saldoCentavos: 600000 }),
];
const base = { posicoes: POSICOES, metaCentavos: 1800000, mesesReserva: 6, ritmoMensalCentavos: 150000, mesHoje: "2026-11" };

describe("resumoReserva", () => {
  const r = resumoReserva(base);

  it("guardado = aplicado + a aplicar", () => {
    expect([r.guardadoCentavos, r.aplicadoCentavos, r.aAplicarCentavos]).toEqual([900000, 300000, 600000]);
  });

  it("meta, custo fixo mensal, % e % só do aplicado (arredondado)", () => {
    expect(r.metaCentavos).toBe(1800000);
    expect(r.custoFixoMensalCentavos).toBe(300000);
    expect(r.pctMeta).toBe(50);
    expect(r.pctMetaSoAplicado).toBe(17); // 16,67
  });

  it("meses cobertos com 1 casa, sem erro de arredondamento", () => {
    expect(r.mesesCobertos).toBe(3);
    expect(resumoReserva({ ...base, metaCentavos: 2100000 }).mesesCobertos).toBe(2.6); // 900000 × 6 / 2100000 = 2,57
  });

  it("falta e projeção no ritmo", () => {
    expect(r.faltaCentavos).toBe(900000);
    expect(r.projecao).toMatchObject({ meses: 6, mesAno: "mai/2027" });
    expect(r.projecao!.serie.map((p) => p.centavos)).toEqual([900000, 1050000, 1200000, 1350000, 1500000, 1650000, 1800000]);
    expect(r.projecao!.serie.map((p) => p.mes)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
  });

  it("simulações: R$ 1.000, ritmo e R$ 2.000, em ordem", () => {
    expect(r.simulacoes).toEqual([
      { aporteCentavos: 100000, meses: 9, mesAno: "ago/2027" },
      { aporteCentavos: 150000, meses: 6, mesAno: "mai/2027" },
      { aporteCentavos: 200000, meses: 5, mesAno: "abr/2027" },
    ]);
  });

  it("último ponto da série nunca passa da meta", () => {
    const p = projetar(1000050, 2000000, 125000, "2026-11")!;
    expect(p).toMatchObject({ meses: 8, mesAno: "jul/2027" });
    expect(p.serie).toHaveLength(9);
    expect(p.serie.at(-2)!.centavos).toBe(1875050);
    expect(p.serie.at(-1)!.centavos).toBe(2000000);
  });

  it("ritmo zero ou negativo: sem projeção; chips só com os valores fixos", () => {
    for (const ritmo of [0, -50000]) {
      const s = resumoReserva({ ...base, ritmoMensalCentavos: ritmo });
      expect(s.projecao).toBeNull();
      expect(s.simulacoes.map((x) => x.aporteCentavos)).toEqual([100000, 200000]);
    }
  });

  it("ritmo igual a um chip não repete", () => {
    expect(simular(900000, 1800000, 100000, "2026-11").map((x) => x.aporteCentavos)).toEqual([100000, 200000]);
  });

  it("meta atingida: falta 0, sem projeção e sem simulações", () => {
    const s = resumoReserva({ ...base, metaCentavos: 800000 });
    expect(s).toMatchObject({ faltaCentavos: 0, projecao: null, simulacoes: [] });
    expect(s.pctMeta).toBe(113);
  });

  it("leva junto a meta automática e se a meta foi digitada", () => {
    expect(resumoReserva({ ...base, metaCalculadaCentavos: 1500000, metaDigitada: true })).toMatchObject({ metaCentavos: 1800000, metaCalculadaCentavos: 1500000, metaDigitada: true });
    expect(resumoReserva(base)).toMatchObject({ metaCalculadaCentavos: 1800000, metaDigitada: false });
  });

  it("sem posições: tudo zero", () => {
    const s = resumoReserva({ ...base, posicoes: [] });
    expect(s).toMatchObject({ guardadoCentavos: 0, pctMeta: 0, mesesCobertos: 0, faltaCentavos: 1800000 });
  });

  it("sem meta (sem gastos fixos): nada de projeção nem divisão por zero", () => {
    const s = resumoReserva({ ...base, metaCentavos: 0 });
    expect(s).toMatchObject({ pctMeta: 0, mesesCobertos: 0, faltaCentavos: 0, projecao: null, simulacoes: [], custoFixoMensalCentavos: 0 });
  });

  it("saldo negativo (resgates maiores que o informado) conta como zero", () => {
    const s = resumoReserva({ ...base, posicoes: [pos({ id: 1, status: "aplicado", saldoCentavos: -500 })] });
    expect(s.guardadoCentavos).toBe(0);
  });

  it("projeção longa demais (> 10 anos): sem série", () => {
    const p = projetar(0, 1800000, 1000, "2026-11")!;
    expect(p.meses).toBe(1800);
    expect(p.serie).toEqual([]);
  });

  it("mês provisório entra no aviso", () => {
    expect(resumoReserva({ ...base, mesesProvisorios: ["2026-10"] })).toMatchObject({ provisorio: true, mesesProvisorios: ["2026-10"] });
    expect(resumoReserva(base).provisorio).toBe(false);
  });
});

describe("ritmoMensal", () => {
  const t = (mes: string, valorCentavos: number): TransacaoMetrica =>
    ({ mes, data: `${mes}-05`, descricao: "x", descricaoOriginal: "x", valorCentavos, contaTipo: "conta", categoriaId: null, categoriaNome: null, categoriaCor: null, categoriaTipo: null, ignorarNoTotal: false });

  it("média da sobra dos 3 últimos meses fechados (o mês de hoje fica fora)", () => {
    const ts = [t("2026-07", 900000), t("2026-08", 100000), t("2026-09", 200000), t("2026-10", 300000), t("2026-11", 999999)];
    expect(ritmoMensal(ts, "2026-11")).toEqual({ ritmoCentavos: 200000, meses: ["2026-10", "2026-09", "2026-08"] });
  });

  it("sem meses fechados: ritmo 0", () => {
    expect(ritmoMensal([t("2026-11", 5000)], "2026-11")).toEqual({ ritmoCentavos: 0, meses: [] });
  });
});

describe("formatos e blocos", () => {
  it("valores grandes truncam os centavos", () => {
    expect(reaisTruncados(1234599)).toBe("R$ 12.345");
    expect(reaisTruncados(-10)).toBe("R$ 0");
  });

  it("mês/ano e 'mil' do gráfico", () => {
    expect(mesAno("2027-07")).toBe("jul/2027");
    expect(milCurto(1234599)).toBe("12,3 mil");
    expect(milCurto(2000000)).toBe("20,0 mil");
  });

  it("blocos enchem de baixo para cima, o parcial na proporção", () => {
    expect(preenchimentoBlocos(3.1, 6).map((x) => Math.round(x * 100) / 100)).toEqual([1, 1, 1, 0.1, 0, 0]);
    expect(preenchimentoBlocos(9, 4)).toEqual([1, 1, 1, 1]);
    expect(preenchimentoBlocos(0, 12)).toHaveLength(12);
  });

  it("detalhe da posição", () => {
    expect(detalhePosicao({ instituicao: "Banco Exemplo", liquidez: "imediata", status: "aplicado" })).toBe("Banco Exemplo · liquidez diária");
    expect(detalhePosicao({ instituicao: "Conta corrente", liquidez: "conta_corrente", status: "a_aplicar" })).toBe("Conta corrente · ainda sem destino");
    expect(detalhePosicao({ instituicao: null, liquidez: "d1", status: "aplicado" })).toBe("resgate em D+1");
  });

  it("amostra o gráfico mantendo o primeiro e o último mês", () => {
    const serie = Array.from({ length: 61 }, (_, i) => ({ mes: String(i), centavos: i }));
    const a = amostrarSerie(serie);
    expect(a.length).toBeLessThanOrEqual(26);
    expect(a[0].mes).toBe("0");
    expect(a.at(-1)!.mes).toBe("60");
    expect(amostrarSerie(serie.slice(0, 9))).toHaveLength(9);
  });
});
