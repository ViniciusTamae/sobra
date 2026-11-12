import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  chavesDeduplicacao,
  ehMovimentoInvestimento,
  decodificarArquivo,
  ErroFormato,
  faturaEstaAberta,
  lerExtrato,
  normalizarDescricao,
  paraCentavos,
  paraData,
  vencimentoPeloNome,
} from "@/lib/parse";

const fixture = (nome: string) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), "utf8");
const soma = (xs: { valorCentavos: number; ignorarNoTotal: boolean }[]) =>
  xs.filter((t) => !t.ignorarNoTotal).reduce((s, t) => s + t.valorCentavos, 0);

describe("paraCentavos", () => {
  it.each([
    ["78,90", 7890],
    ["1.234,56", 123456],
    ["- 3.120,45", -312045],
    ["-3.120,45", -312045],
    ["-123.45", -12345],
    ["4500.00", 450000],
    ["4500", 450000],
    ["1.234", 123400],
    ["0,5", 50],
    ["R$ 12,30", 1230],
    ["(12,30)", -1230],
    ["+7,00", 700],
    ["12.345.678,90", 1234567890],
  ])("%s → %i", (bruto, esperado) => {
    expect(paraCentavos(bruto)).toBe(esperado);
  });

  it("nunca usa float: 0,1 + 0,2 somam exatos", () => {
    expect(paraCentavos("0,10") + paraCentavos("0,20")).toBe(30);
  });

  it.each(["", "abc", "12,3,4x", "--5", "R$"])("recusa %j", (bruto) => {
    expect(() => paraCentavos(bruto)).toThrow();
  });
});

describe("paraData", () => {
  it.each([
    ["2026-10-31", "2026-10-31"],
    ["31/10/2026", "2026-10-31"],
    ["20261031", "2026-10-31"],
    ["20261031000000[-3:BRT]", "2026-10-31"],
  ])("%s → %s", (bruta, esperada) => {
    expect(paraData(bruta)).toBe(esperada);
  });

  it.each(["2026-02-30", "31/04/2026", "ontem", ""])("recusa %j", (bruta) => {
    expect(() => paraData(bruta)).toThrow();
  });
});

describe("normalizarDescricao", () => {
  it.each([
    ["iFood - NuPay", "IFOOD - NUPAY"],
    ["Uber *Trip", "UBER TRIP"],
    ["99food *Bar Exemplo", "99FOOD BAR EXEMPLO"],
    ["Colchoes Exemplo - Parcela 4/10", "COLCHOES EXEMPLO"],
    ["Floricultura Exemplo - Parcela 2/2", "FLORICULTURA EXEMPLO"],
    ["Transferência enviada pelo Pix - Família", "TRANSFERENCIA ENVIADA PELO PIX - FAMILIA"],
    ["PAG*JOSEMARIA  4F8A9C21B3", "PAG JOSEMARIA"],
    ["Netflix.com", "NETFLIX.COM"],
  ])("%s → %s", (original, esperada) => {
    expect(normalizarDescricao(original)).toBe(esperada);
  });
});

describe("fatura do cartão Nubank (CSV)", () => {
  const r = lerExtrato("Nubank_2026-11-06.csv", fixture("nubank-exemplo.csv"));

  it("detecta cartão, CSV e o vencimento pelo nome", () => {
    expect(r).toMatchObject({ banco: "nubank", tipo: "cartao", formato: "csv", vencimento: "2026-11-06" });
    expect(r.descricaoTipo).toBe("Fatura do cartão Nubank");
    expect(r.erros).toEqual([]);
    expect(r.transacoes).toHaveLength(15);
  });

  it("compra vira gasto (negativo) e estorno vira entrada", () => {
    expect(r.transacoes[0]).toEqual({
      data: "2026-10-31",
      descricaoOriginal: "iFood - NuPay",
      valorCentavos: -7890,
      ignorarNoTotal: false,
    });
    expect(r.transacoes.find((t) => t.descricaoOriginal === "Fiap")?.valorCentavos).toBe(-123456);
    expect(r.transacoes.find((t) => t.descricaoOriginal.startsWith("Estorno"))?.valorCentavos).toBe(3500);
  });

  it("pagamento da fatura fica fora dos totais", () => {
    const pagamento = r.transacoes.find((t) => t.descricaoOriginal === "Pagamento recebido");
    expect(pagamento).toMatchObject({ valorCentavos: 312045, ignorarNoTotal: true });
    expect(r.transacoes.filter((t) => t.ignorarNoTotal)).toHaveLength(1);
  });

  it("a soma bate com o total da fatura (R$ 2.285,23)", () => {
    expect(soma(r.transacoes)).toBe(-228523);
  });
});

describe("extrato da conta Nubank", () => {
  it("CSV: data DD/MM/AAAA, valor com ponto, identificador e pagamento de fatura", () => {
    const r = lerExtrato("NU_123_01OUT2026_31OUT2026.csv", fixture("nubank-conta-exemplo.csv"));
    expect(r).toMatchObject({ tipo: "conta", formato: "csv", descricaoTipo: "Extrato da conta Nubank" });
    expect(r.vencimento).toBeUndefined();
    expect(r.transacoes).toHaveLength(5);
    expect(r.transacoes[0]).toMatchObject({ data: "2026-10-01", valorCentavos: 450000, idExterno: "a1b2c3d4-0001-4000-8000-000000000001" });
    expect(r.transacoes.find((t) => t.descricaoOriginal === "Pagamento de fatura")?.ignorarNoTotal).toBe(true);
    expect(soma(r.transacoes)).toBe(450000 - 145000 - 70000 - 6000);
  });

  it("OFX: lê STMTTRN, sinal do extrato, FITID e decodifica &amp;", () => {
    const r = lerExtrato("extrato.ofx", fixture("nubank-exemplo.ofx"));
    expect(r).toMatchObject({ tipo: "conta", formato: "ofx" });
    expect(r.transacoes).toHaveLength(4);
    expect(r.transacoes[3]).toMatchObject({
      data: "2026-10-18",
      valorCentavos: -6000,
      idExterno: "a1b2c3d4-0005-4000-8000-000000000005",
      descricaoOriginal: "Compra no débito - PAG*JOSEMARIA & CIA",
    });
    expect(r.transacoes[2].ignorarNoTotal).toBe(true);
  });

  it("OFX de cartão (CCSTMTRS) é reconhecido como cartão", () => {
    const ofx = fixture("nubank-exemplo.ofx").replace(/<STMTRS>/g, "<CCSTMTRS>").replace(/<\/STMTRS>/g, "</CCSTMTRS>");
    expect(lerExtrato("fatura.ofx", ofx).tipo).toBe("cartao");
  });
});

describe("arquivos problemáticos", () => {
  it("linha ruim vira erro e o resto do arquivo segue", () => {
    const r = lerExtrato("x.csv", 'date,title,amount\n2026-10-01,Ok,"10,00"\n2026-13-01,Data ruim,"5,00"\n2026-10-02,,"1,00"\n');
    expect(r.transacoes).toHaveLength(1);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4]);
  });

  it("aceita BOM e quebra de linha do Windows", () => {
    const r = lerExtrato("x.csv", '﻿date,title,amount\r\n2026-10-01,Padaria,"10,00"\r\n');
    expect(r.transacoes[0]).toMatchObject({ descricaoOriginal: "Padaria", valorCentavos: -1000 });
  });

  it("CSV que não é do Nubank é recusado com mensagem clara", () => {
    expect(() => lerExtrato("x.csv", "nome,idade\nAna,30\n")).toThrow(ErroFormato);
  });

  it("arquivo sem nenhuma transação válida é recusado", () => {
    expect(() => lerExtrato("x.csv", "date,title,amount\n")).toThrow(/Nenhuma transação/);
  });

  it("decodifica Windows-1252 quando não é UTF-8", () => {
    const latin1 = Uint8Array.from([0x46, 0x61, 0x6d, 0xed, 0x6c, 0x69, 0x61]); // "Família" em 1252
    expect(decodificarArquivo(latin1.buffer)).toBe("Família");
    expect(decodificarArquivo(new TextEncoder().encode("Família").buffer as ArrayBuffer)).toBe("Família");
  });
});

describe("chavesDeduplicacao", () => {
  const r = lerExtrato("Nubank_2026-11-06.csv", fixture("nubank-exemplo.csv"));

  it("duas compras idênticas no mesmo dia têm chaves diferentes", () => {
    const chaves = chavesDeduplicacao(r.transacoes, 1);
    expect(new Set(chaves).size).toBe(chaves.length);
    const ubers = chaves.filter((c) => c.includes("Uber *Trip"));
    expect(ubers).toHaveLength(2);
    expect(ubers[0]).not.toBe(ubers[1]);
  });

  it("reimportar o mesmo arquivo gera as mesmas chaves", () => {
    expect(chavesDeduplicacao(r.transacoes, 1)).toEqual(chavesDeduplicacao(lerExtrato("y.csv", fixture("nubank-exemplo.csv")).transacoes, 1));
  });

  it("parcelas de meses diferentes não colidem", () => {
    const [a, b] = chavesDeduplicacao(
      [
        { data: "2026-10-12", descricaoOriginal: "Colchoes - Parcela 4/10", valorCentavos: -10000, ignorarNoTotal: false },
        { data: "2026-10-12", descricaoOriginal: "Colchoes - Parcela 5/10", valorCentavos: -10000, ignorarNoTotal: false },
      ],
      1,
    );
    expect(a).not.toBe(b);
  });

  it("com id do banco usa o id (mesmo pagamento no CSV e no OFX da conta = mesma chave)", () => {
    const csv = chavesDeduplicacao(lerExtrato("c.csv", fixture("nubank-conta-exemplo.csv")).transacoes, 2);
    const ofx = chavesDeduplicacao(lerExtrato("c.ofx", fixture("nubank-exemplo.ofx")).transacoes, 2);
    expect(ofx.every((k) => csv.includes(k))).toBe(true);
  });

  it("a mesma linha em contas diferentes não colide", () => {
    const t = [{ data: "2026-10-01", descricaoOriginal: "X", valorCentavos: -100, ignorarNoTotal: false }];
    expect(chavesDeduplicacao(t, 1)).not.toEqual(chavesDeduplicacao(t, 2));
  });
});

describe("fatura aberta", () => {
  const cartao = { tipo: "cartao" as const, transacoes: [] };

  it("pelo vencimento: aberta até ~7 dias antes de vencer", () => {
    expect(faturaEstaAberta({ ...cartao, vencimento: "2026-12-06" }, "2026-11-12")).toBe(true);
    expect(faturaEstaAberta({ ...cartao, vencimento: "2026-12-06" }, "2026-12-01")).toBe(false);
  });

  it("sem vencimento: aberta se a última compra foi há menos de 7 dias", () => {
    const t = (data: string) => ({ data, descricaoOriginal: "x", valorCentavos: -1, ignorarNoTotal: false });
    expect(faturaEstaAberta({ tipo: "cartao", transacoes: [t("2026-11-10")] }, "2026-11-12")).toBe(true);
    expect(faturaEstaAberta({ tipo: "cartao", transacoes: [t("2026-10-01")] }, "2026-11-12")).toBe(false);
  });

  it("extrato da conta nunca é 'fatura aberta'", () => {
    expect(faturaEstaAberta({ tipo: "conta", transacoes: [] }, "2026-11-12")).toBe(false);
  });

  it("vencimentoPeloNome", () => {
    expect(vencimentoPeloNome("Nubank_2026-12-06.csv")).toBe("2026-12-06");
    expect(vencimentoPeloNome("extrato.csv")).toBeUndefined();
  });
});

describe("movimentos de investimento (fora dos totais)", () => {
  it.each([
    ["Aplicação RDB", true],
    ["Resgate RDB", true],
    ["APLICACAO CDB", true],
    ["Dinheiro guardado na caixinha", true],
    ["Resgate da caixinha Viagem", true],
    ["Compra no débito - RDB ESPORTES", false],
    ["Transferência enviada pelo Pix - Fulano", false],
    ["Aplicativo Uber", false],
  ])("%s → %s", (descricao, esperado) => {
    expect(ehMovimentoInvestimento(descricao)).toBe(esperado);
  });

  it("no extrato da conta, aplicação e resgate ficam fora dos totais", () => {
    const csv = [
      "Data,Valor,Identificador,Descrição",
      "05/10/2026,500.00,id-1,Resgate RDB",
      "10/10/2026,-450.00,id-2,Aplicação RDB",
      "10/10/2026,-30.00,id-3,Compra no débito - PADARIA EXEMPLO",
    ].join("\n");
    const r = lerExtrato("conta.csv", csv);
    expect(r.transacoes.map((t) => t.ignorarNoTotal)).toEqual([true, true, false]);
  });
});
