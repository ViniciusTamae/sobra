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
  describe("a mesma compra do arquivo e do banco com valor ou dia diferente (entre_fontes)", () => {
    const arq = (id: number, p: Partial<LinhaDup> = {}) => l(id, { fonte: "arquivo", descricaoOriginal: "Curso Exemplo - Parcela 2/10", ...p });
    const bco = (id: number, p: Partial<LinhaDup> = {}) => l(id, { fonte: "banco", descricaoOriginal: "CURSO EXEMPLO", ...p });

    it("mesmo nome, 1 dia e valor diferente, uma de cada fonte = par para conferir", () => {
      const g = acharDuplicados([arq(1, { valorCentavos: -45000 }), bco(2, { data: "2026-10-31", valorCentavos: -46200 })], () => false);
      expect(g).toEqual([expect.objectContaining({ chave: "fontes|1|2", tipo: "entre_fontes" })]);
      expect(g[0].linhas.map((x) => x.id)).toEqual([1, 2]);
    });
    it("não junta: mesma fonte, 2 dias, outro nome ou outra conta", () => {
      expect(acharDuplicados([arq(1), arq(2, { valorCentavos: -100 })], () => false)).toEqual([]);
      expect(acharDuplicados([arq(1), bco(2, { data: "2026-11-01", valorCentavos: -100 })], () => false)).toEqual([]); // 2 dias e outro valor
      expect(acharDuplicados([arq(1), bco(2, { data: "2026-11-05" })], () => false)).toEqual([]); // 6 dias
      expect(acharDuplicados([arq(1), bco(2, { descricaoOriginal: "Outro Curso" })], () => false)).toEqual([]);
      expect(acharDuplicados([arq(1), bco(2, { contaId: 2 })], () => false)).toEqual([]);
    });
    it("cada linha num par só, o mais parecido primeiro; quem já está num grupo igual fica fora", () => {
      const g = acharDuplicados(
        [arq(1, { valorCentavos: -100 }), arq(2, { valorCentavos: -500 }), bco(3, { valorCentavos: -490 }), bco(4, { data: "2026-10-29", valorCentavos: -110 })],
        () => false,
      );
      expect(g.map((x) => x.chave).sort()).toEqual(["fontes|1|4", "fontes|2|3"]);
      const iguais = acharDuplicados([arq(1), arq(2), bco(3, { valorCentavos: -1 })], () => false);
      expect(iguais.map((x) => x.tipo)).toEqual(["igual"]); // 1 e 2 já são um grupo igual: o 3 não vira par com eles
    });
    it("mesmo valor: até 5 dias de diferença ainda é par", () => {
      expect(acharDuplicados([arq(1), bco(2, { data: "2026-11-04" })], () => false).map((g) => g.chave)).toEqual(["fontes|1|2"]);
    });
    it("'são diferentes' vale para o par", () => {
      expect(acharDuplicados([arq(1), bco(2, { valorCentavos: -1 })], (k) => k === "fontes|1|2")).toEqual([]);
    });
  });
});
