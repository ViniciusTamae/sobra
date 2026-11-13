import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, previaImportacao, type EntradaImportacao } from "@/lib/importar";
import { criarTransacao, excluirTransacao, listarTransacoes, mesesComDados, resumirFiltro } from "@/lib/transacoes";
import { db } from "@/lib/db";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} }); // banco de testes, nunca o do app

function entrada(nomeFixture: string, nomeArquivo = nomeFixture): EntradaImportacao {
  const r = lerExtrato(nomeArquivo, readFileSync(new URL(`../fixtures/${nomeFixture}`, import.meta.url), "utf8"));
  return { arquivo: nomeArquivo, tipo: r.tipo, formato: r.formato, faturaAberta: false, vencimento: r.vencimento, transacoes: r.transacoes };
}

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
});

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("prévia", () => {
  it("conta novos e para revisar e não grava nada", async () => {
    const p = await previaImportacao(entrada("nubank-exemplo.csv"));
    expect(p.resumo).toMatchObject({ existem: 0, aImportar: 15 });
    // "Pag*Loja do Ze" e "Colchoes/Passagens/Estorno Exemplo" não têm regra
    expect(p.linhas.filter((l) => l.situacao === "revisar")).toHaveLength(4);
    expect(p.resumo.totalNovosCentavos).toBe(232023); // compras novas (sem o estorno e o pagamento)
    const [{ n }] = await admin`select (select count(*) from transacoes) + (select count(*) from importacoes) + (select count(*) from regras) as n`;
    expect(Number(n)).toBe(0);
  });
});

describe("importar", () => {
  it("importar a mesma fatura 2x não duplica nada", async () => {
    const e = entrada("nubank-exemplo.csv", "Nubank_2026-11-06.csv");
    expect(await importar(e)).toMatchObject({ inseridas: 15, existiam: 0 });

    const p = await previaImportacao(e);
    expect(p.resumo).toMatchObject({ novos: 0, revisar: 0, existem: 15, aImportar: 0 });
    expect(await importar(e)).toMatchObject({ inseridas: 0, existiam: 15 });

    const [{ n }] = await admin`select count(*)::int as n from transacoes`;
    expect(n).toBe(15);
  });

  it("a soma salva bate com a soma do arquivo", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const lista = await listarTransacoes({ mes: "2026-10" });
    expect(resumirFiltro(lista).totalGastosCentavos).toBe(232023); // só compras
    const liquido = lista.filter((t) => !t.ignorarNoTotal).reduce((s, t) => s + t.valorCentavos, 0);
    expect(liquido).toBe(-228523);
  });

  it("período sobreposto: só entram as linhas que faltavam", async () => {
    const e = entrada("nubank-exemplo.csv");
    await importar({ ...e, transacoes: e.transacoes.slice(0, 10) });
    expect(await importar(e)).toMatchObject({ inseridas: 5, existiam: 10 });
  });

  it("extrato da conta em CSV e depois em OFX: as mesmas transações não entram de novo", async () => {
    expect((await importar(entrada("nubank-conta-exemplo.csv"))).inseridas).toBe(5);
    expect((await importar(entrada("nubank-exemplo.ofx"))).inseridas).toBe(0);
  });

  it("categoriza por regras, cria as regras iniciais e grava tudo cifrado", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const lista = await listarTransacoes({ mes: "2026-10" });
    const cat = (d: string) => lista.find((t) => t.descricaoOriginal === d)?.categoriaNome;
    expect(cat("iFood - NuPay")).toBe("Delivery");
    expect(cat("99food *Bar Exemplo")).toBe("Delivery");
    expect(cat("Uber *Trip")).toBe("Transporte");
    expect(cat("Netflix.com")).toBe("Assinaturas");
    expect(cat("Fiap")).toBe("Educação");
    expect(cat("Supermercado Extra")).toBe("Mercado");
    expect(cat("Pag*Loja do Ze")).toBeNull();
    expect(lista.find((t) => t.descricaoOriginal === "Pag*Loja do Ze")?.precisaRevisao).toBe(true);

    const [{ n }] = await admin`select count(*)::int as n from regras`;
    expect(n).toBeGreaterThan(20);

    // Busca só nas colunas de texto cifrado e nos campos em claro; hash/padrao_hash são HMAC em hex
    // (podem conter qualquer sequência de dígitos por acaso, ex.: "7890") e ficam fora.
    const trans = await admin`select descricao_original_cifrada, descricao_cifrada, valor_cifrado from transacoes`;
    const regras = await admin`select padrao_cifrado from regras`;
    const imps = await admin`select arquivo_cifrado from importacoes`;
    for (const linha of [...trans, ...regras, ...imps]) for (const v of Object.values(linha)) expect(v).toMatch(/^v1\./);
    const bruto = JSON.stringify([trans, regras, imps]);
    for (const proibido of ["iFood", "IFOOD", "Netflix", "78,90", "-7890", "Nubank_", "nubank-exemplo"]) {
      expect(bruto, proibido).not.toContain(proibido);
    }
  });

  it("pagamento da fatura é salvo mas fica fora dos totais", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const lista = await listarTransacoes({ mes: "2026-10" });
    const pag = lista.find((t) => t.descricaoOriginal === "Pagamento recebido");
    expect(pag).toMatchObject({ ignorarNoTotal: true, categoriaId: null, precisaRevisao: false });
    expect(resumirFiltro(lista).quantidadeGastos).toBe(13);
  });
});

describe("lista de gastos", () => {
  beforeEach(async () => {
    await importar(entrada("nubank-exemplo.csv"));
  });

  it("filtra por mês, categoria, sem categoria e busca", async () => {
    expect(await mesesComDados()).toEqual(["2026-10"]);
    expect(await listarTransacoes({ mes: "2026-11" })).toEqual([]);

    const [delivery] = await admin<{ id: number }[]>`select id from categorias where nome = 'Delivery'`;
    const d = await listarTransacoes({ mes: "2026-10", categoria: delivery.id });
    expect(d.map((t) => t.descricaoOriginal).sort()).toEqual(["99food *Bar Exemplo", "iFood - NuPay"]);

    const sem = await listarTransacoes({ mes: "2026-10", categoria: "sem" });
    expect(sem.every((t) => t.categoriaId === null && !t.ignorarNoTotal)).toBe(true);

    expect((await listarTransacoes({ mes: "2026-10", busca: "uber" })).length).toBe(2);
    expect((await listarTransacoes({ mes: "2026-10", busca: "  Netflix " })).length).toBe(1);
    expect(await listarTransacoes({ mes: "2026-10", busca: "não existe" })).toEqual([]);
  });

  it("resumo: total, por categoria e maior gasto", async () => {
    const r = resumirFiltro(await listarTransacoes({ mes: "2026-10" }));
    expect(r.totalGastosCentavos).toBe(232023);
    expect(r.maiorGasto).toEqual({ descricao: "Fiap", centavos: 123456 });
    expect(r.porCategoria[0]).toMatchObject({ nome: "Educação", centavos: 123456 });
    expect(r.porCategoria.reduce((s, c) => s + c.centavos, 0)).toBe(232023);
  });

  it("lançar na mão e excluir", async () => {
    const { id } = await criarTransacao({ data: "2026-10-20", descricao: "Feira de domingo", valorCentavos: -4250, categoriaId: null, contaId: 2 });
    const lista = await listarTransacoes({ mes: "2026-10", busca: "feira" });
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ origem: "manual", valorCentavos: -4250, contaNome: "Nubank conta" });

    expect(await excluirTransacao(id)).toBe(true);
    expect(await excluirTransacao(id)).toBe(false);
    expect(await listarTransacoes({ mes: "2026-10", busca: "feira" })).toEqual([]);
  });
});

describe("mês de referência", () => {
  it("fatura com vencimento no nome: todos os gastos contam no mês do vencimento", async () => {
    // Compras de 05/10 a 31/10, fatura vence 06/11 → tudo em novembro
    await importar(entrada("nubank-exemplo.csv", "Nubank_2026-11-06.csv"));
    expect(await mesesComDados()).toEqual(["2026-11"]);
    expect(await listarTransacoes({ mes: "2026-10" })).toEqual([]);
    const nov = await listarTransacoes({ mes: "2026-11" });
    expect(nov).toHaveLength(15);
    expect(nov.every((t) => t.mes === "2026-11")).toBe(true);
    expect(nov.find((t) => t.descricaoOriginal === "Fiap")?.data).toBe("2026-10-20"); // data real preservada
  });

  it("sem vencimento (arquivo sem data no nome): mês da própria compra", async () => {
    await importar(entrada("nubank-exemplo.csv", "fatura.csv"));
    expect(await mesesComDados()).toEqual(["2026-10"]);
  });

  it("reimportar com o vencimento corrige o mês do que já existia, sem duplicar", async () => {
    await importar(entrada("nubank-exemplo.csv", "fatura.csv"));
    const r = await importar(entrada("nubank-exemplo.csv", "Nubank_2026-11-06.csv"));
    expect(r).toMatchObject({ inseridas: 0, existiam: 15, mesCorrigido: 15 });
    expect(await mesesComDados()).toEqual(["2026-11"]);
    expect(await importar(entrada("nubank-exemplo.csv", "Nubank_2026-11-06.csv"))).toMatchObject({ mesCorrigido: 0 });
  });

  it("extrato da conta sempre usa o mês da transação", async () => {
    await importar(entrada("nubank-conta-exemplo.csv", "Nubank_2026-12-06.csv"));
    expect(await mesesComDados()).toEqual(["2026-10"]);
  });

  it("+ Gasto conta no mês da data", async () => {
    await criarTransacao({ data: "2026-09-15", descricao: "Feira", valorCentavos: -1000, categoriaId: null, contaId: 3 });
    expect(await mesesComDados()).toEqual(["2026-09"]);
  });
});

describe("investimentos (aplicação e resgate)", () => {
  const extrato = (linhas: [string, number, string][]): EntradaImportacao => ({
    arquivo: "conta.csv",
    tipo: "conta",
    formato: "csv",
    faturaAberta: false,
    transacoes: linhas.map(([data, reais, desc], i) => ({
      data,
      descricaoOriginal: desc,
      valorCentavos: Math.round(reais * 100),
      idExterno: `inv-${i}`,
      ignorarNoTotal: desc.includes("RDB"),
    })),
  });

  it("entram fora do total, na categoria Investimentos/Reserva", async () => {
    await importar(extrato([["2026-10-05", 500, "Resgate RDB"], ["2026-10-10", -450, "Aplicação RDB"], ["2026-10-10", -30, "Compra no débito - PADARIA"]]));
    const lista = await listarTransacoes({ mes: "2026-10" });
    for (const d of ["Resgate RDB", "Aplicação RDB"]) {
      expect(lista.find((t) => t.descricaoOriginal === d)).toMatchObject({ ignorarNoTotal: true, categoriaNome: "Investimentos/Reserva", precisaRevisao: false });
    }
    const r = resumirFiltro(lista);
    expect(r.totalGastosCentavos).toBe(3000);
  });

  it("reimportar marca como fora do total o que antes entrou como gasto/renda, sem tirar a categoria escolhida", async () => {
    // Simula a importação antiga (antes da correção): RDB contava no total
    const antigo = extrato([["2026-10-05", 500, "Resgate RDB"], ["2026-10-10", -450, "Aplicação RDB"]]);
    antigo.transacoes.forEach((t) => (t.ignorarNoTotal = false));
    await importar(antigo);
    const [aplicacao] = await listarTransacoes({ mes: "2026-10", busca: "aplicacao rdb" });
    await admin`update transacoes set categoria_id = (select id from categorias where nome = 'Outros') where id = ${aplicacao.id}`;

    const r = await importar(extrato([["2026-10-05", 500, "Resgate RDB"], ["2026-10-10", -450, "Aplicação RDB"]]));
    expect(r).toMatchObject({ inseridas: 0, foraDoTotal: 2 });
    const lista = await listarTransacoes({ mes: "2026-10" });
    expect(lista.every((t) => t.ignorarNoTotal)).toBe(true);
    expect(lista.find((t) => t.descricaoOriginal === "Aplicação RDB")?.categoriaNome).toBe("Outros"); // a escolha foi mantida
    expect(lista.find((t) => t.descricaoOriginal === "Resgate RDB")?.categoriaNome).toBe("Investimentos/Reserva");
    expect((await importar(extrato([["2026-10-05", 500, "Resgate RDB"]]))).foraDoTotal).toBe(0);
  });
});
