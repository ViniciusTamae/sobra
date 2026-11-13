import { describe, expect, it } from "vitest";
import { filtrarVisao, resumirExtrato, tipoNoExtrato, totalEntradas, type TransacaoVisao } from "@/lib/visoes";

const t = (descricaoOriginal: string, reais: number, conta: "cartao" | "conta" | "dinheiro", ignorar = false, categoriaId: number | null = null): TransacaoVisao => ({
  data: "2026-11-05",
  descricaoOriginal,
  valorCentavos: Math.round(reais * 100),
  contaTipo: conta === "cartao" ? "cartao" : "conta",
  contaNome: conta === "cartao" ? "Nubank cartão" : conta === "dinheiro" ? "Dinheiro" : "Nubank conta",
  categoriaId,
  ignorarNoTotal: ignorar,
});

// Um mês inventado: salário, resgate da reserva para pagar a fatura, aplicação.
const LISTA = [
  t("Transferência recebida pelo Pix - EMPRESA EXEMPLO", 5200, "conta"),
  t("Transferência Recebida - Beltrano Exemplo", 250, "conta"),
  t("Resgate RDB", 3000, "conta", true),
  t("Pagamento de fatura", -3120.45, "conta", true),
  t("Aplicação RDB", -2950, "conta", true),
  t("Aplicação RDB", -40, "conta", true),
  t("Transferência enviada pelo Pix - Fulano Exemplo", -720, "conta", false, 17),
  t("Compra no débito - PADARIA EXEMPLO", -22.4, "conta"),
  t("iFood - NuPay", -78.9, "cartao", false, 4),
  t("Estorno Loja Exemplo", 35, "cartao"),
  t("Pagamento recebido", 3120.45, "cartao", true),
  t("Feira (dinheiro)", -42.5, "dinheiro"),
];

describe("visões da aba Gastos", () => {
  it("gastos: só saídas e estornos do cartão; nada de salário, resgate, aplicação ou fatura", () => {
    expect(filtrarVisao(LISTA, "gastos").map((x) => x.descricaoOriginal)).toEqual([
      "Transferência enviada pelo Pix - Fulano Exemplo",
      "Compra no débito - PADARIA EXEMPLO",
      "iFood - NuPay",
      "Estorno Loja Exemplo",
      "Feira (dinheiro)",
    ]);
  });

  it("gastos separados por cartão e por conta", () => {
    expect(filtrarVisao(LISTA, "gastos", "cartao").map((x) => x.descricaoOriginal)).toEqual(["iFood - NuPay", "Estorno Loja Exemplo"]);
    expect(filtrarVisao(LISTA, "gastos", "conta").map((x) => x.descricaoOriginal)).toEqual([
      "Transferência enviada pelo Pix - Fulano Exemplo",
      "Compra no débito - PADARIA EXEMPLO",
      "Feira (dinheiro)",
    ]);
  });

  it("entradas: salário e Pix recebido; resgate da reserva e estorno não são entrada", () => {
    expect(filtrarVisao(LISTA, "entradas").map((x) => x.descricaoOriginal)).toEqual([
      "Transferência recebida pelo Pix - EMPRESA EXEMPLO",
      "Transferência Recebida - Beltrano Exemplo",
    ]);
    expect(totalEntradas(LISTA)).toBe(545000);
  });

  it("extrato: tudo da conta do banco (inclusive investimento e fatura), sem cartão e sem dinheiro", () => {
    const e = filtrarVisao(LISTA, "extrato");
    expect(e).toHaveLength(8);
    expect(e.every((x) => x.contaNome === "Nubank conta")).toBe(true);
  });

  it("resumo do extrato (conta à mão)", () => {
    // entrou 5.450 · gastou 720 + 22,40 = 742,40 · aplicado 2.990 · resgatado 3.000 · fatura 3.120,45
    // saldo = 5.450 + 3.000 − 3.120,45 − 2.990 − 742,40 = 1.597,15
    expect(resumirExtrato(LISTA)).toEqual({
      entrouCentavos: 545000,
      gastouCentavos: 74240,
      aplicadoCentavos: 299000,
      resgatadoCentavos: 300000,
      faturaPagaCentavos: 312045,
      saldoCentavos: 159715,
    });
  });

  it("tipo de cada linha no extrato", () => {
    expect(LISTA.slice(0, 8).map(tipoNoExtrato)).toEqual(["entrada", "entrada", "resgate", "fatura", "aplicacao", "aplicacao", "gasto", "gasto"]);
  });
});
