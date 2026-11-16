import { describe, expect, it } from "vitest";
import { faturaCalculada } from "@/lib/fatura";

describe("faturaCalculada", () => {
  const sem = { doArquivo: null, dia: null, doSync: null };
  it("pelo dia do vencimento: aberta até o fechamento (7 dias antes), depois fechada", () => {
    expect(faturaCalculada({ ...sem, dia: 6 }, "2026-12", "2026-11-16")).toEqual({ vencimento: "2026-12-06", fechamento: "2026-11-29", aberta: true });
    expect(faturaCalculada({ ...sem, dia: 6 }, "2026-12", "2026-11-29")).toMatchObject({ aberta: false });
    expect(faturaCalculada({ ...sem, dia: 6 }, "2026-11", "2026-11-16")).toEqual({ vencimento: "2026-11-06", fechamento: "2026-10-30", aberta: false });
  });
  it("o vencimento da fatura importada vale mais que o dia (vencimento que caiu em outro dia)", () => {
    expect(faturaCalculada({ doArquivo: "2026-11-09", dia: 6, doSync: null }, "2026-11", "2026-11-01")).toEqual({ vencimento: "2026-11-09", fechamento: "2026-11-02", aberta: true });
  });
  it("dia 31 em mês curto: o último dia; sem nada, sem fatura", () => {
    expect(faturaCalculada({ ...sem, dia: 31 }, "2027-02", "2027-01-01")?.vencimento).toBe("2027-02-28");
    expect(faturaCalculada({ ...sem, doSync: "2026-10-06" }, "2026-10", "2026-11-16")?.vencimento).toBe("2026-10-06");
    expect(faturaCalculada(sem, "2026-11", "2026-11-16")).toBeNull();
  });
});
