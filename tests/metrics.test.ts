import { describe, expect, it } from "vitest";
import {
  anomalias,
  fixoVsVariavel,
  gastosPorCategoria,
  legenda,
  maioresGastos,
  mesAnterior,
  recorrentes,
  reserva,
  resumoDoMes,
  totaisDoMes,
  variacao,
  type TransacaoMetrica,
} from "@/lib/metrics";

const CAT = {
  moradia: { id: 1, nome: "Moradia", cor: "#C8452A", tipo: "fixo" },
  mercado: { id: 2, nome: "Mercado", cor: "#E9A93B", tipo: "variavel" },
  familia: { id: 3, nome: "Família", cor: "#2E5EAA", tipo: "fixo" },
  delivery: { id: 4, nome: "Delivery", cor: "#8E4162", tipo: "variavel" },
  transporte: { id: 5, nome: "Transporte", cor: "#4E7D4D", tipo: "variavel" },
  assinaturas: { id: 7, nome: "Assinaturas", cor: "#5B4B8A", tipo: "fixo" },
  lazer: { id: 10, nome: "Lazer", cor: "#D0708A", tipo: "variavel" },
  compras: { id: 11, nome: "Compras", cor: "#7A5C3E", tipo: "variavel" },
  receita: { id: 14, nome: "Receita PJ", cor: "#3F6E3E", tipo: "receita" },
  outros: { id: 99, nome: "Outros", cor: "#A39A8A", tipo: "variavel" },
} as const;

function t(
  data: string,
  descricao: string,
  reais: number,
  conta: "cartao" | "conta",
  cat: keyof typeof CAT | null,
  ignorar = false,
  mes = data.slice(0, 7),
): TransacaoMetrica {
  const c = cat ? CAT[cat] : null;
  return {
    data,
    mes,
    descricao: descricao.toUpperCase(),
    descricaoOriginal: descricao,
    valorCentavos: Math.round(reais * 100),
    contaTipo: conta,
    categoriaId: c?.id ?? null,
    categoriaNome: c?.nome ?? null,
    categoriaCor: c?.cor ?? null,
    categoriaTipo: (c?.tipo as TransacaoMetrica["categoriaTipo"]) ?? null,
    ignorarNoTotal: ignorar,
  };
}

/*
 * Três meses inventados. Contas feitas à mão:
 *
 * AGO  entrou 6.000,00 | saiu 1.450 + 700 + 800 + 44,90 = 2.994,90 | sobrou 3.005,10 | fixo 2.194,90
 * SET  entrou 6.000,00 | saiu 1.450 + 700 + 900 + 44,90 + (50+60+55) = 3.259,90 | sobrou 2.740,10 | fixo 2.194,90
 * OUT  entrou 6.200,00 | saiu 1.450 + 700 + (980 − 30 estorno) + 44,90 + (50+400) + 420 + 100 + 80 + 20 = 4.214,90
 *      sobrou 1.985,10 | fixo 2.194,90 | variação da sobra vs SET = (1.985,10 − 2.740,10) / 2.740,10 = −27,55% → −28%
 *      taxa de poupança = 1.985,10 / 6.200 = 32,02% → 32%
 * Pagamento de fatura (−3.000) em todo mês: fora de tudo.
 */
const TS: TransacaoMetrica[] = [
  // agosto
  t("2026-08-01", "PIX recebido Cliente", 6000, "conta", "receita"),
  t("2026-08-05", "Aluguel", -1450, "conta", "moradia"),
  t("2026-08-10", "PIX Família", -700, "conta", "familia"),
  t("2026-08-12", "Supermercado", -800, "cartao", "mercado"),
  t("2026-08-25", "Netflix", -44.9, "cartao", "assinaturas"),
  t("2026-08-06", "Pagamento de fatura", -3000, "conta", null, true),
  // setembro
  t("2026-09-01", "PIX recebido Cliente", 6000, "conta", "receita"),
  t("2026-09-05", "Aluguel", -1450, "conta", "moradia"),
  t("2026-09-10", "PIX Família", -700, "conta", "familia"),
  t("2026-09-12", "Supermercado", -900, "cartao", "mercado"),
  t("2026-09-25", "Netflix", -44.9, "cartao", "assinaturas"),
  t("2026-09-14", "iFood", -50, "cartao", "delivery"),
  t("2026-09-18", "iFood", -60, "cartao", "delivery"),
  t("2026-09-22", "iFood", -55, "cartao", "delivery"),
  t("2026-09-06", "Pagamento de fatura", -3000, "conta", null, true),
  // outubro
  t("2026-10-01", "PIX recebido Cliente", 6200, "conta", "receita"),
  t("2026-10-05", "Aluguel", -1450, "conta", "moradia"),
  t("2026-10-10", "PIX Família", -700, "conta", "familia"),
  t("2026-10-12", "Supermercado", -980, "cartao", "mercado"),
  t("2026-10-13", "Estorno Supermercado", 30, "cartao", "mercado"),
  t("2026-10-25", "Netflix", -44.9, "cartao", "assinaturas"),
  t("2026-10-14", "iFood", -50, "cartao", "delivery"),
  t("2026-10-18", "iFood festa", -400, "cartao", "delivery"),
  t("2026-10-20", "Posto Shell", -420, "cartao", "transporte"),
  t("2026-10-21", "Cinema", -100, "cartao", "lazer"),
  t("2026-10-22", "Loja", -80, "cartao", "compras"),
  t("2026-10-23", "Diversos", -20, "cartao", "outros"),
  t("2026-10-06", "Pagamento de fatura", -3000, "conta", null, true),
  t("2026-10-05", "Pagamento recebido", 3000, "cartao", null, true),
];

describe("totais (conta à mão)", () => {
  it.each([
    ["2026-08", 600000, 299490, 300510],
    ["2026-09", 600000, 325990, 274010],
    ["2026-10", 620000, 421490, 198510],
  ])("%s: entrou %i, saiu %i, sobrou %i", (mes, entrou, saiu, sobrou) => {
    expect(totaisDoMes(TS, mes)).toEqual({ entrouCentavos: entrou, saiuCentavos: saiu, sobrouCentavos: sobrou });
  });

  it("estorno do cartão abate o gasto e não vira renda", () => {
    const so = [t("2026-10-01", "Loja", -100, "cartao", "compras"), t("2026-10-02", "Estorno Loja", 100, "cartao", "compras")];
    expect(totaisDoMes(so, "2026-10")).toEqual({ entrouCentavos: 0, saiuCentavos: 0, sobrouCentavos: 0 });
  });

  it("só a fatura (sem extrato da conta): entrou 0 e a sobra fica negativa", () => {
    const so = [t("2026-10-01", "Loja", -100, "cartao", "compras")];
    expect(totaisDoMes(so, "2026-10")).toEqual({ entrouCentavos: 0, saiuCentavos: 10000, sobrouCentavos: -10000 });
  });

  it("mês sem nada", () => {
    expect(totaisDoMes(TS, "2026-11")).toEqual({ entrouCentavos: 0, saiuCentavos: 0, sobrouCentavos: 0 });
  });
});

describe("categorias", () => {
  it("por categoria em outubro (Mercado já com o estorno)", () => {
    expect(gastosPorCategoria(TS, "2026-10").map((f) => [f.nome, f.centavos])).toEqual([
      ["Moradia", 145000],
      ["Mercado", 95000],
      ["Família", 70000],
      ["Delivery", 45000],
      ["Transporte", 42000],
      ["Lazer", 10000],
      ["Compras", 8000],
      ["Assinaturas", 4490],
      ["Outros", 2000],
    ]);
  });

  it("a soma das categorias é o que saiu", () => {
    const soma = gastosPorCategoria(TS, "2026-10").reduce((s, f) => s + f.centavos, 0);
    expect(soma).toBe(totaisDoMes(TS, "2026-10").saiuCentavos);
  });

  it("legenda: 5 maiores + Outros (100 + 80 + 44,90 + 20 = 244,90)", () => {
    const l = legenda(gastosPorCategoria(TS, "2026-10"));
    expect(l.map((f) => [f.nome, f.centavos])).toEqual([
      ["Moradia", 145000],
      ["Mercado", 95000],
      ["Família", 70000],
      ["Delivery", 45000],
      ["Transporte", 42000],
      ["Outros", 24490],
    ]);
    expect(l.reduce((s, f) => s + f.centavos, 0)).toBe(421490);
  });

  it("legenda com poucas categorias fica igual", () => {
    const f = gastosPorCategoria(TS, "2026-08");
    expect(legenda(f)).toEqual(f);
  });

  it("sem categoria aparece como 'Sem categoria'", () => {
    const f = gastosPorCategoria([t("2026-10-01", "Pag*Ze", -35, "cartao", null)], "2026-10");
    expect(f).toEqual([expect.objectContaining({ categoriaId: null, nome: "Sem categoria", centavos: 3500 })]);
  });

  it("fixo vs. variável em outubro: fixo 2.194,90", () => {
    expect(fixoVsVariavel(TS, "2026-10")).toEqual({ fixoCentavos: 219490, variavelCentavos: 202000, semCategoriaCentavos: 0 });
  });
});

describe("variação", () => {
  it("arredonda e trata base zero/negativa", () => {
    expect(variacao(198510, 274010)).toBe(-28);
    expect(variacao(112, 100)).toBe(12);
    expect(variacao(100, 0)).toBeNull();
    expect(variacao(100, -50)).toBeNull();
    expect(variacao(100, null)).toBeNull();
  });

  it("mesAnterior atravessa o ano", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesAnterior("2026-10", 3)).toBe("2026-07");
  });
});

describe("reserva (conta à mão)", () => {
  /*
   * fixo médio (ago, set, out) = 2.194,90 → meta 6 × 2.194,90 = 13.169,40
   * guardado 5.000 → 5.000 / 13.169,40 = 37,96% → 37% → 3 blocos
   * sobra média = (3.005,10 + 2.740,10 + 1.985,10) / 3 = 2.576,77
   * falta 8.169,40 / 2.576,77 = 3,17 → 4 meses
   */
  it("meta, progresso e meses que faltam", () => {
    expect(reserva(TS, "2026-10", 6, 500000)).toEqual({
      metaCentavos: 1316940,
      metaCalculadaCentavos: 1316940,
      metaDigitada: false,
      atualCentavos: 500000,
      fixoMedioCentavos: 219490,
      pct: 37,
      blocos: 3,
      faltamMeses: 4,
    });
  });

  it("meta batida: 100%, 10 blocos, faltam 0", () => {
    expect(reserva(TS, "2026-10", 6, 2000000)).toMatchObject({ pct: 100, blocos: 10, faltamMeses: 0 });
  });

  it("sobra média não positiva: não dá para prever", () => {
    const so = [t("2026-10-05", "Aluguel", -1450, "conta", "moradia")];
    expect(reserva(so, "2026-10", 6, 0)).toMatchObject({ metaCentavos: 870000, pct: 0, blocos: 0, faltamMeses: null });
  });

  it("meta digitada substitui o cálculo (e o automático continua disponível)", () => {
    // meta 10.000; guardado 5.000 = 50%; falta 5.000 / 2.576,77 = 1,94 → 2 meses
    expect(reserva(TS, "2026-10", 6, 500000, 1000000)).toMatchObject({
      metaCentavos: 1000000,
      metaCalculadaCentavos: 1316940,
      metaDigitada: true,
      pct: 50,
      blocos: 5,
      faltamMeses: 2,
    });
    // null ou 0: volta ao automático
    expect(reserva(TS, "2026-10", 6, 0, null)).toMatchObject({ metaCentavos: 1316940, metaDigitada: false });
    expect(reserva(TS, "2026-10", 6, 0, 0)).toMatchObject({ metaCentavos: 1316940, metaDigitada: false });
  });

  it("só olha meses até o selecionado", () => {
    expect(reserva(TS, "2026-08", 6, 0).metaCentavos).toBe(1316940);
  });
});

describe("maiores gastos", () => {
  it("top 5 de outubro", () => {
    expect(maioresGastos(TS, "2026-10").map((g) => [g.descricao, g.centavos])).toEqual([
      ["Aluguel", 145000],
      ["Supermercado", 98000],
      ["PIX Família", 70000],
      ["Posto Shell", 42000],
      ["iFood festa", 40000],
    ]);
  });
});

describe("anomalias", () => {
  it("gasto fora do padrão da categoria (iFood de 400 contra média 55)", () => {
    const a = anomalias(TS, "2026-10");
    expect(a).toContainEqual({ tipo: "gasto", descricao: "iFood festa", data: "2026-10-18", categoria: "Delivery", centavos: 40000, mediaCentavos: 5500 });
  });

  it("categoria que subiu mais de 30% (Delivery: 450 contra média 82,50 = +445%)", () => {
    const a = anomalias(TS, "2026-10");
    expect(a).toContainEqual({ tipo: "categoria", categoria: "Delivery", centavos: 45000, mediaCentavos: 8250, variacaoPct: 445 });
    // Mercado: 950 contra (800 + 900)/2 = 850 → +12%, não é anomalia
    expect(a.find((x) => x.tipo === "categoria" && x.categoria === "Mercado")).toBeUndefined();
  });

  it("sem histórico, nada é anomalia", () => {
    expect(anomalias(TS, "2026-08")).toEqual([]);
  });
});

describe("recorrentes", () => {
  it("aluguel, família e Netflix se repetem; mercado varia demais; iFood (várias vezes no mês) não é assinatura", () => {
    expect(recorrentes(TS, "2026-10")).toEqual([
      { descricao: "Aluguel", categoria: "Moradia", valorMensalCentavos: 145000, valorAnualCentavos: 1740000, meses: 3 },
      { descricao: "PIX Família", categoria: "Família", valorMensalCentavos: 70000, valorAnualCentavos: 840000, meses: 3 },
      { descricao: "Netflix", categoria: "Assinaturas", valorMensalCentavos: 4490, valorAnualCentavos: 53880, meses: 3 },
    ]);
  });

  it("assinatura que parou há mais de um mês não conta", () => {
    const so = [t("2026-06-01", "Spotify", -21.9, "cartao", "assinaturas"), t("2026-07-01", "Spotify", -21.9, "cartao", "assinaturas")];
    expect(recorrentes(so, "2026-10")).toEqual([]);
    expect(recorrentes(so, "2026-08")).toHaveLength(1);
  });
});

describe("resumoDoMes", () => {
  it("junta tudo para a aba Mês", () => {
    const r = resumoDoMes(TS, "2026-10", { mesesReserva: 6, reservaAtualCentavos: 500000 });
    expect(r).toMatchObject({
      mes: "2026-10",
      mesAnterior: "2026-09",
      temDados: true,
      totais: { entrouCentavos: 620000, saiuCentavos: 421490, sobrouCentavos: 198510 },
      totaisMesAnterior: { sobrouCentavos: 274010 },
      variacaoSobraPct: -28,
      taxaPoupancaPct: 32,
      reserva: { pct: 37, blocos: 3, faltamMeses: 4 },
    });
    expect(r.legenda).toHaveLength(6);
    expect(r.maioresGastos).toHaveLength(5);
  });

  it("mês sem dados e sem mês anterior", () => {
    const r = resumoDoMes(TS, "2027-01", { mesesReserva: 6, reservaAtualCentavos: 0 });
    expect(r).toMatchObject({ temDados: false, totaisMesAnterior: null, variacaoSobraPct: null, taxaPoupancaPct: null, legenda: [] });
  });
});

describe("mês de referência (cartão conta no mês do vencimento da fatura)", () => {
  // Fatura que vence em 06/12 com compras de 30/10 a 09/11: tudo conta em dezembro.
  const fatura = [
    t("2026-10-30", "Loja - Parcela 4/10", -100, "cartao", "compras", false, "2026-12"),
    t("2026-11-05", "Pagamento recebido", 3000, "cartao", null, true, "2026-12"),
    t("2026-11-09", "iFood", -42.1, "cartao", "delivery", false, "2026-12"),
  ];

  it("os gastos entram no mês de referência, não no mês da compra", () => {
    expect(totaisDoMes(fatura, "2026-12").saiuCentavos).toBe(14210);
    expect(totaisDoMes(fatura, "2026-10").saiuCentavos).toBe(0);
    expect(totaisDoMes(fatura, "2026-11").saiuCentavos).toBe(0);
  });

  it("maiores gastos mostram a data real da compra", () => {
    expect(maioresGastos(fatura, "2026-12").map((g) => g.data)).toEqual(["2026-10-30", "2026-11-09"]);
  });

  it("o mês anterior e os meses com dados seguem o mês de referência", () => {
    const r = resumoDoMes(fatura, "2026-12", { mesesReserva: 6, reservaAtualCentavos: 0 });
    expect(r.temDados).toBe(true);
    expect(r.totaisMesAnterior).toBeNull();
  });
});

describe("gasto marcado como fixo", () => {
  const celular = (data: string, reais: number, cat: keyof typeof CAT | null) => ({ ...t(data, "Operadora Exemplo", reais, "conta", cat), marcadoFixo: true });

  it("conta no fixo mesmo em categoria variável ou sem categoria", () => {
    const ts = [
      t("2026-10-02", "Aluguel", -1450, "conta", "moradia"),
      t("2026-10-03", "Mercado", -300, "cartao", "mercado"),
      celular("2026-10-05", -59.9, "compras"),
      celular("2026-10-06", -10, null),
    ];
    expect(fixoVsVariavel(ts, "2026-10")).toEqual({ fixoCentavos: 145000 + 5990 + 1000, variavelCentavos: 30000, semCategoriaCentavos: 0 });
  });

  it("estorno abate o próprio grupo: estorno do fixo não mexe no variável da mesma categoria", () => {
    const ts = [
      t("2026-10-03", "Loja", -200, "cartao", "compras"),
      { ...t("2026-10-05", "Operadora Exemplo", -100, "cartao", "compras"), marcadoFixo: true },
      { ...t("2026-10-06", "Operadora Exemplo", 30, "cartao", "compras"), marcadoFixo: true },
    ];
    expect(fixoVsVariavel(ts, "2026-10")).toEqual({ fixoCentavos: 7000, variavelCentavos: 20000, semCategoriaCentavos: 0 });
  });

  it("entra na meta da reserva (meses × fixo médio)", () => {
    const ts = [t("2026-10-02", "Aluguel", -1000, "conta", "moradia"), celular("2026-10-05", -100, "compras")];
    expect(reserva(ts, "2026-10", 6, 0)).toMatchObject({ fixoMedioCentavos: 110000, metaCentavos: 660000 });
  });
});
