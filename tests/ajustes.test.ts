import { describe, expect, it } from "vitest";
import { normalizarPadrao, sugerirPadrao } from "@/lib/padrao";
import { gerarCsv, type LinhaExportacao } from "@/lib/exportar";

describe("sugerirPadrao", () => {
  it.each([
    ["PAG*JOSEMARIA", "JOSEMARIA"],
    ["Compra no débito - PAG*JOSEMARIA", "JOSEMARIA"],
    ["Transferência enviada pelo Pix - M SILVA", "M SILVA"],
    ["Ec *Loja Exemplo - Parcela 4/4", "LOJA EXEMPLO"],
    ["iFood - NuPay", "IFOOD - NUPAY"],
    ["Pix", "PIX"], // não sobra nada além do prefixo: mantém
  ])("%s → %s", (descricao, esperado) => {
    expect(sugerirPadrao(descricao)).toBe(esperado);
  });
});

describe("normalizarPadrao", () => {
  it("normaliza e exige 3 caracteres úteis", () => {
    expect(normalizarPadrao(" josemaria ")).toBe("JOSEMARIA");
    expect(normalizarPadrao("Padaria São João")).toBe("PADARIA SAO JOAO");
    expect(normalizarPadrao("ab")).toBeNull();
    expect(normalizarPadrao("* - *")).toBeNull();
  });
});

describe("gerarCsv", () => {
  const base: LinhaExportacao = {
    data: "2026-10-31",
    mes: "2026-11",
    descricaoOriginal: "iFood - NuPay",
    categoriaNome: "Delivery",
    contaNome: "Nubank cartão",
    valorCentavos: -7890,
    origem: "regra",
    ignorarNoTotal: false,
  };

  it("abre no Excel em português: BOM, ';', vírgula decimal, CRLF", () => {
    const csv = gerarCsv([base]);
    expect(csv.startsWith("﻿Data;Mês de referência;Descrição;Categoria;Conta;Valor (R$);Origem;Conta no total\r\n")).toBe(true);
    expect(csv).toContain("31/10/2026;2026-11;iFood - NuPay;Delivery;Nubank cartão;-78,90;regra;sim\r\n");
  });

  it("valores: milhar sem separador, centavos com zero à esquerda, positivos sem sinal", () => {
    const csv = gerarCsv([
      { ...base, valorCentavos: -123456 },
      { ...base, valorCentavos: 5 },
      { ...base, valorCentavos: 450000, ignorarNoTotal: true },
    ]);
    expect(csv).toContain(";-1234,56;");
    expect(csv).toContain(";0,05;");
    expect(csv).toContain(";4500,00;regra;não");
  });

  it("escapa ';' e aspas e protege contra fórmula (CSV injection)", () => {
    const csv = gerarCsv([
      { ...base, descricaoOriginal: 'Loja "Boa"; Centro' },
      { ...base, descricaoOriginal: "=HYPERLINK(\"http://x\")", categoriaNome: null },
      { ...base, descricaoOriginal: "+5511999", origem: "manual" },
    ]);
    expect(csv).toContain(';"Loja ""Boa""; Centro";');
    expect(csv).toContain(";\"'=HYPERLINK(\"\"http://x\"\")\";Sem categoria;");
    expect(csv).toContain(";'+5511999;");
    expect(csv).toContain(";manual;");
  });

  it("sem transações: só o cabeçalho", () => {
    expect(gerarCsv([]).split("\r\n").filter(Boolean)).toHaveLength(1);
  });
});
