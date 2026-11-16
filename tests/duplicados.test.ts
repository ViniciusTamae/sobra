import { describe, expect, it } from "vitest";
import { acharDuplicados, chaveDuplicado, nomeParaComparar, qualFica, type LinhaDup } from "@/lib/duplicados";

const l = (id: number, p: Partial<LinhaDup> = {}): LinhaDup => ({
  id,
  contaId: 1,
  data: "2026-10-30",
  valorCentavos: -1980,
  descricaoOriginal: "Uber *Trip",
  categoriaId: null,
  origem: "regra",
  precisaRevisao: false,
  ...p,
});

describe("duplicados", () => {
  it("mesmo nome escrito diferente (arquivo × banco) conta como o mesmo", () => {
    expect(nomeParaComparar("Uber *Trip")).toBe(nomeParaComparar("UBER* TRIP"));
    expect(chaveDuplicado(l(1))).toBe(chaveDuplicado(l(2, { descricaoOriginal: "UBER TRIP SAO PAULO BR" })));
  });
  it("mesma conta + dia + valor + nome = grupo; muda qualquer um, não é", () => {
    const g = acharDuplicados(
      [
        l(1),
        l(2, { descricaoOriginal: "UBER* TRIP" }),
        l(3, { data: "2026-10-31" }), // outro dia
        l(4, { valorCentavos: -1990 }), // outro valor
        l(5, { contaId: 2 }), // outra conta
        l(6, { descricaoOriginal: "99 Pop" }), // outro nome
      ],
      () => false,
    );
    expect(g.map((x) => x.linhas.map((y) => y.id))).toEqual([[1, 2]]);
  });
  it("o que você já disse que é diferente não volta", () => {
    expect(acharDuplicados([l(1), l(2)], (k) => k === chaveDuplicado(l(1)))).toEqual([]);
  });
  it("qualFica: a sua categoria > categoria confirmada > palpite > sem categoria; empate, o mais antigo", () => {
    expect(qualFica([l(1), l(2, { categoriaId: 5, origem: "ia", precisaRevisao: true })]).id).toBe(2);
    expect(qualFica([l(1, { categoriaId: 5, origem: "ia", precisaRevisao: true }), l(2, { categoriaId: 6 })]).id).toBe(2);
    expect(qualFica([l(1, { categoriaId: 6 }), l(2, { categoriaId: 7, origem: "manual" })]).id).toBe(2);
    expect(qualFica([l(3), l(1)]).id).toBe(1);
  });
});
