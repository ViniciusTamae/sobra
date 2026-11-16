import { describe, expect, it } from "vitest";
import { agruparPendentes } from "@/lib/lote";

const l = (descricaoOriginal: string, valorCentavos: number, mes: string, categoriaId: number | null = null) => ({ descricaoOriginal, valorCentavos, mes, categoriaId });

describe("agruparPendentes", () => {
  it("junta pelo trecho da regra (mesma loja escrita diferente), soma e ordena pelo maior grupo", () => {
    const g = agruparPendentes([
      l("PADARIA EXEMPLO SAO PAULO BR", -1000, "2026-09"),
      l("Padaria Exemplo SP", -1500, "2026-11"),
      l("Padaria Exemplo", -500, "2026-10", 7),
      l("Transferência enviada pelo Pix - Fulana de Tal Exemplo - •••.123.456-•• - BANCO", -20000, "2026-10", 3),
      l("Transferência enviada pelo Pix - Fulana de Tal Exemplo - •••.123.456-•• - BANCO", -20000, "2026-11", 3),
      l("Transferência recebida pelo Pix - EMPRESA EXEMPLO LTDA - 00.000.000/0001-00", 500000, "2026-11"),
      l("ab", -100, "2026-11"), // trecho curto demais: fica de fora
    ]);
    expect(g.map((x) => [x.padrao, x.quantidade, x.totalCentavos, x.primeiroMes, x.ultimoMes, x.transferencia, x.palpiteId])).toEqual([
      ["PADARIA EXEMPLO", 3, 3000, "2026-09", "2026-11", false, 7],
      ["FULANA DE TAL EXEMPLO", 2, 40000, "2026-10", "2026-11", true, 3],
      ["EMPRESA EXEMPLO LTDA", 1, 500000, "2026-11", "2026-11", true, null],
    ]);
    expect(g[1].exemplo).toBe("Pix para Fulana de Tal Exemplo");
  });
  it("vazio", () => {
    expect(agruparPendentes([])).toEqual([]);
  });
});
