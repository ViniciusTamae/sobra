import { describe, expect, it } from "vitest";
import { arredondar10, filtrarMotivos, mesesDaBase, resumoDasSugestoes, sugerirOrcamentos, type CategoriaParaOrcamento } from "@/lib/orcamento";
import type { TransacaoMetrica } from "@/lib/metrics";

const CATS: CategoriaParaOrcamento[] = [
  { id: 1, nome: "Moradia", cor: "#111", tipo: "fixo", orcamentoCentavos: null },
  { id: 2, nome: "Mercado", cor: "#222", tipo: "variavel", orcamentoCentavos: 80000 },
  { id: 3, nome: "Outros", cor: "#333", tipo: "variavel", orcamentoCentavos: null },
  { id: 4, nome: "Receita PJ", cor: "#444", tipo: "receita", orcamentoCentavos: null },
  { id: 5, nome: "Lazer", cor: "#555", tipo: "variavel", orcamentoCentavos: null },
];

function t(mes: string, reais: number, categoriaId: number | null, extra: Partial<TransacaoMetrica> = {}): TransacaoMetrica {
  const c = CATS.find((x) => x.id === categoriaId);
  return {
    data: `${mes}-10`,
    mes,
    descricao: "X",
    descricaoOriginal: "X",
    valorCentavos: Math.round(reais * 100),
    contaTipo: "conta",
    categoriaId,
    categoriaNome: c?.nome ?? null,
    categoriaCor: c?.cor ?? null,
    categoriaTipo: c?.tipo ?? null,
    ignorarNoTotal: false,
    ...extra,
  };
}

// Ago, Set, Out fechados; Nov (mês de hoje) ainda aberto.
const TS = [
  t("2026-08", -1400, 1), t("2026-09", -1450, 1), t("2026-10", -1450.5, 1),
  t("2026-08", -600, 2), t("2026-09", -700, 2), t("2026-10", -800, 2),
  // Outros: celular marcado como fixo (60) + coisas soltas pequenas
  t("2026-08", -59.9, 3, { marcadoFixo: true }), t("2026-09", -59.9, 3, { marcadoFixo: true }), t("2026-10", -64.9, 3, { marcadoFixo: true }),
  t("2026-09", -10, 3),
  t("2026-08", 6000, 4), t("2026-09", 6000, 4), t("2026-10", 6000, 4),
  t("2026-11", -5000, 2), // mês de hoje: fora da base
];

describe("sugestão de orçamento", () => {
  it("base: até 3 meses com dados antes do mês de hoje; só o de hoje se não houver outro", () => {
    expect(mesesDaBase(TS, "2026-11")).toEqual(["2026-10", "2026-09", "2026-08"]);
    expect(mesesDaBase([t("2026-11", -10, 2)], "2026-11")).toEqual(["2026-11"]);
    expect(mesesDaBase([], "2026-11")).toEqual([]);
  });

  it("arredonda para cima de R$ 10 em R$ 10", () => {
    expect(arredondar10(145050)).toBe(146000);
    expect(arredondar10(70000)).toBe(70000);
    expect(arredondar10(1)).toBe(1000);
  });

  it("fixa = maior mês; variável = média; nunca abaixo dos fixos marcados; receita e categoria sem gasto ficam fora", () => {
    const { meses, sugestoes } = sugerirOrcamentos(TS, CATS, "2026-11");
    expect(meses).toHaveLength(3);
    const por = new Map(sugestoes.map((s) => [s.nome, s]));
    expect(por.get("Moradia")).toMatchObject({ base: "maior", maiorCentavos: 145050, sugeridoCentavos: 146000 });
    expect(por.get("Mercado")).toMatchObject({ base: "media", mediaCentavos: 70000, sugeridoCentavos: 70000, atualCentavos: 80000 });
    // Outros: média (59,90 + 69,90 + 64,90)/3 = 64,90, mas o maior mês dos fixos marcados é 64,90 → base "fixos" só se maior que a média
    const outros = por.get("Outros")!;
    expect(outros.fixosMarcadosCentavos).toBe(6490);
    expect(outros.sugeridoCentavos).toBeGreaterThanOrEqual(outros.fixosMarcadosCentavos);
    expect(por.has("Receita PJ")).toBe(false);
    expect(por.has("Lazer")).toBe(false);
    expect(sugestoes[0].tipo).toBe("fixo"); // fixas primeiro
    expect(sugestoes.find((s) => s.nome === "Mercado")!.sugeridoCentavos).toBeLessThan(500000); // o mês de hoje não entra
  });

  it("variável com fixo marcado acima da média usa o fixo como piso", () => {
    const ts = [t("2026-09", -100, 3, { marcadoFixo: true }), t("2026-10", 0.01, 3), t("2026-08", -1, 2)];
    // Outros: set 100, out 0 (só um centavo positivo na conta não conta como gasto) → média 50, fixo 100
    const s = sugerirOrcamentos(ts, CATS, "2026-11").sugestoes.find((x) => x.nome === "Outros")!;
    expect(s).toMatchObject({ base: "fixos", fixosMarcadosCentavos: 10000, sugeridoCentavos: 10000 });
    expect(s.motivo).toMatch(/marcados como fixos/);
  });

  it("sem nada importado: nenhuma sugestão", () => {
    expect(sugerirOrcamentos([], CATS, "2026-11")).toEqual({ meses: [], sugestoes: [] });
  });

  it("motivos da IA: só os com números do resumo e categoria existente", () => {
    const { meses, sugestoes } = sugerirOrcamentos(TS, CATS, "2026-11");
    const resumo = resumoDasSugestoes(meses, sugestoes);
    const ok = filtrarMotivos(
      {
        motivos: [
          { categoria: "moradia", motivo: "Fixa: o maior mês foi R$ 1.450,50, então R$ 1.460 cobre até o mês mais caro." },
          { categoria: "Mercado", motivo: "Você gastou R$ 9.999 com mercado, vale cortar." }, // número inventado
          { categoria: "Categoria que não existe", motivo: "Texto qualquer sem número." },
          { categoria: "Outros", motivo: "curto" },
        ],
      },
      resumo,
    );
    expect([...ok.keys()]).toEqual(["Moradia"]);
    expect(filtrarMotivos(null, resumo).size).toBe(0);
  });
});
