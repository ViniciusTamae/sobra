import { describe, expect, it } from "vitest";
import { descricaoCurta, normalizarPadrao, sugerirPadrao } from "@/lib/padrao";
import { gerarCsv, type LinhaExportacao } from "@/lib/exportar";

describe("sugerirPadrao", () => {
  it.each([
    ["PAG*JOSEMARIA", "JOSEMARIA"],
    ["Compra no débito - PAG*JOSEMARIA", "JOSEMARIA"],
    ["Transferência enviada pelo Pix - M SILVA", "M SILVA"],
    ["Transferência enviada pelo Pix - Fulana de Tal Exemplo - •••.123.456-•• - BANCO EXEMPLO (0000) Agência: 1 Conta: 1234-5", "FULANA DE TAL EXEMPLO"],
    ["Transferência recebida pelo Pix - EMPRESA EXEMPLO LTDA - 00.000.000/0001-00 - BANCO", "EMPRESA EXEMPLO LTDA"],
    ["Transferência Recebida - Beltrano Exemplo - •••.000.000-•• - NU PAGAMENTOS", "BELTRANO EXEMPLO"],
    ["Ec *Loja Exemplo - Parcela 4/4", "LOJA EXEMPLO"],
    ["iFood - NuPay", "IFOOD"],
    // O mesmo lugar escrito diferente no CSV e no banco (Pluggy) vira o mesmo trecho
    ["PADARIA EXEMPLO SAO PAULO BR", "PADARIA EXEMPLO"],
    ["Padaria Exemplo Sao Paulo", "PADARIA EXEMPLO"],
    ["Padaria Exemplo SP", "PADARIA EXEMPLO"],
    ["Uber *Trip Help.Uber.Com", "UBER TRIP"],
    ["UBER* TRIP", "UBER TRIP"],
    ["MERCADO EXEMPLO 0123 SAO PAULO BRA", "MERCADO EXEMPLO"],
    ["Loja Exemplo Ltda", "LOJA EXEMPLO"],
    ["Netflix.com", "NETFLIX.COM"], // só sobraria o domínio: mantém
    ["SP", "SP"], // curto demais para tirar o fim: mantém
    ["Pix", "PIX"], // não sobra nada além do prefixo: mantém
    // Pix para a mesma pessoa em formatos diferentes (arquivo, Nubank e Itaú pelo banco) → mesmo trecho
    ["Transferência enviada pelo Pix - SAMUEL EXEMPLO - •••.123.456-•• - BANCO X (0001) Agência: 1 Conta: 2-3", "SAMUEL EXEMPLO"],
    ["Pix enviado|Samuel Exemplo", "SAMUEL EXEMPLO"],
    ["PIX ENVIADO - SAMUEL EXEMPLO - 15/10", "SAMUEL EXEMPLO"],
    ["PIX TRANSF SAMUEL EXEMPLO 15/10", "SAMUEL EXEMPLO"],
    ["PIX TRANSF  SAMUEL EXEMPLO15/10", "SAMUEL"], // data colada no nome: sobra o primeiro nome
    ["PIX QRS SAMUEL EXEMPLO 1234567", "SAMUEL EXEMPLO"],
    ["TED ENVIADA 341 0001 SAMUEL EXEMPLO", "SAMUEL EXEMPLO"],
    ["Transferência Pix enviada SAMUEL EXEMPLO BANCO ITAU AG 1", "SAMUEL EXEMPLO"],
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

describe("paleta de cores", () => {
  it("não tem cores repetidas e é a mesma da migration 0004", async () => {
    const { CORES } = await import("@/lib/cores");
    expect(new Set(CORES.map((c) => c.toUpperCase())).size).toBe(CORES.length);
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync(new URL("../supabase/migrations/0004_cores_unicas.sql", import.meta.url), "utf8");
    expect(sql.match(/#[0-9A-F]{6}/g)).toEqual(CORES);
  });

  it("primeiraCorLivre pula as usadas (sem diferenciar maiúsculas) e devolve null quando acabam", async () => {
    const { CORES, primeiraCorLivre } = await import("@/lib/cores");
    expect(primeiraCorLivre([])).toBe(CORES[0]);
    expect(primeiraCorLivre([CORES[0].toLowerCase(), CORES[1]])).toBe(CORES[2]);
    expect(primeiraCorLivre([...CORES])).toBeNull();
  });
});

describe("descricaoCurta", () => {
  it.each([
    ["Transferência enviada pelo Pix - Fulano Exemplo da Silva - •••.222.333-•• - BANCO EXEMPLO (0000) Agência: 1 Conta: 1-9", "Pix para Fulano Exemplo da Silva"],
    ["Transferência recebida pelo Pix - EMPRESA EXEMPLO LTDA - 00.000.000/0001-00 - ITAU", "Pix de EMPRESA EXEMPLO LTDA"],
    ["Transferência Recebida - Beltrano Exemplo - •••.000.111-•• - NU PAGAMENTOS", "Pix de Beltrano Exemplo"],
    ["Compra no débito - MERCEARIA EXEMPLO", "Débito · MERCEARIA EXEMPLO"],
    ["iFood - NuPay", "iFood - NuPay"],
    ["Aplicação RDB", "Aplicação RDB"],
  ])("%s → %s", (original, esperado) => {
    expect(descricaoCurta(original)).toBe(esperado);
  });
});
