import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { alterarCategoria, CategoriaProtegida, CorRepetida, criarCategoria, DestinoInvalido, excluirCategoria, listarCategoriasCompletas, NomeRepetido } from "@/lib/categorias";
import { excluirRegra, listarRegras } from "@/lib/regras";
import { categorizarGrupo, gruposPendentes, listarTransacoes, PadraoInvalido, previaDaRegra, todasAsTransacoes, totalPendentes, trocarCategoria } from "@/lib/transacoes";
import { resumoParaTela } from "@/lib/resumo";
import { gerarCsv } from "@/lib/exportar";
import { db } from "@/lib/db";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

function entrada(fixture: string): EntradaImportacao {
  const r = lerExtrato(fixture, readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8"));
  return { arquivo: fixture, tipo: r.tipo, formato: r.formato, faturaAberta: false, transacoes: r.transacoes };
}
const idCategoria = async (nome: string) => (await admin<{ id: number }[]>`select id from categorias where nome = ${nome}`)[0].id;

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin`delete from categorias where nome like 'Teste%'`;
  await admin`update categorias set orcamento_cifrado = null`;
  await admin`update categorias set tipo = 'fixo' where nome in ('Moradia','Família','Assinaturas','Educação','Impostos PJ')`;
  await admin`update categorias set tipo = 'variavel' where nome in ('Mercado','Delivery','Transporte','Saúde','Lazer')`;
});

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`delete from categorias where nome like 'Teste%'`;
  await admin`update categorias set orcamento_cifrado = null`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("categorias", () => {
  it("orçamento gravado cifrado e lido de volta; zero ou null tira o orçamento", async () => {
    const id = await idCategoria("Delivery");
    await alterarCategoria(id, { orcamentoCentavos: 45000 });
    expect((await listarCategoriasCompletas()).find((c) => c.id === id)?.orcamentoCentavos).toBe(45000);
    const [{ orcamento_cifrado }] = await admin`select orcamento_cifrado from categorias where id = ${id}`;
    expect(orcamento_cifrado).toMatch(/^v1\./);
    await alterarCategoria(id, { orcamentoCentavos: 0 });
    expect((await listarCategoriasCompletas()).find((c) => c.id === id)?.orcamentoCentavos).toBeNull();
  });

  it("mudar fixo/variável recalcula a meta da reserva na hora", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    await importar(entrada("nubank-conta-exemplo.csv"));
    const antes = await resumoParaTela("2026-10");
    expect(antes.reserva.metaCentavos).toBe(1650816); // 6 × 2.751,36

    await alterarCategoria(await idCategoria("Transporte"), { tipo: "fixo" }); // + 249,60 (Uber 2×19,80 + Posto 210)
    expect((await resumoParaTela("2026-10")).reserva.metaCentavos).toBe(6 * (275136 + 24960));

    await alterarCategoria(await idCategoria("Moradia"), { tipo: "variavel" }); // − 1.450
    expect((await resumoParaTela("2026-10")).reserva.metaCentavos).toBe(6 * (275136 + 24960 - 145000));
  });

  it("nova categoria entra antes de Outros; nome repetido é recusado", async () => {
    const { id } = await criarCategoria({ nome: "Teste Pets", tipo: "variavel" });
    const lista = await listarCategoriasCompletas();
    expect(lista.findIndex((c) => c.id === id)).toBeLessThan(lista.findIndex((c) => c.nome === "Outros"));
    await expect(criarCategoria({ nome: "Teste Pets", tipo: "variavel" })).rejects.toBeInstanceOf(NomeRepetido);
  });
});

describe("cores únicas", () => {
  it("as categorias do seed já têm cores todas diferentes", async () => {
    const cores = (await listarCategoriasCompletas()).map((c) => c.cor.toUpperCase());
    expect(new Set(cores).size).toBe(cores.length);
  });

  it("sem cor, a categoria nova ganha a primeira cor livre; cor de outra é recusada", async () => {
    const { CORES } = await import("@/lib/cores");
    const a = await criarCategoria({ nome: "Teste A", tipo: "variavel" });
    expect(a.cor).toBe(CORES[15]); // as 15 primeiras são do seed
    const b = await criarCategoria({ nome: "Teste B", tipo: "variavel" });
    expect(b.cor).toBe(CORES[16]);
    await expect(criarCategoria({ nome: "Teste C", cor: CORES[0], tipo: "variavel" })).rejects.toBeInstanceOf(CorRepetida);
    await expect(criarCategoria({ nome: "Teste D", cor: CORES[0].toLowerCase(), tipo: "variavel" })).rejects.toBeInstanceOf(CorRepetida);
    await expect(alterarCategoria(b.id, { cor: a.cor })).rejects.toBeInstanceOf(CorRepetida);
    expect(await alterarCategoria(b.id, { cor: b.cor })).toBe(true); // manter a própria cor pode
  });
});

describe("trocar categoria e 'usar sempre'", () => {
  it("troca na mão e sai de 'para revisar'", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const [ze] = await listarTransacoes({ mes: "2026-10", busca: "loja do ze" });
    expect(ze).toMatchObject({ categoriaId: null, precisaRevisao: true });
    const lazer = await idCategoria("Lazer");
    expect(await trocarCategoria(ze.id, { categoriaId: lazer })).toEqual({ encontrada: true, aplicadaEm: 0, meses: 0 });
    const [depois] = await listarTransacoes({ mes: "2026-10", busca: "loja do ze" });
    expect(depois).toMatchObject({ categoriaId: lazer, precisaRevisao: false, origem: "manual" });
  });

  it("usar sempre cria a regra, aplica nos outros sem categoria e a próxima importação acerta", async () => {
    await importar(entrada("nubank-conta-exemplo.csv")); // "Compra no débito - PAG*JOSEMARIA" sem regra
    const [jose] = await listarTransacoes({ mes: "2026-10", busca: "josemaria" });
    const mercado = await idCategoria("Mercado");
    await trocarCategoria(jose.id, { categoriaId: mercado, criarRegra: { padrao: "josemaria" } });

    const regras = await listarRegras();
    expect(regras[0]).toMatchObject({ padrao: "JOSEMARIA", categoriaNome: "Mercado" }); // a mais nova primeiro
    const [{ padrao_cifrado }] = await admin`select padrao_cifrado from regras where id = ${regras[0].id}`;
    expect(padrao_cifrado).not.toContain("JOSEMARIA");

    // OFX da mesma conta traz o mesmo gasto (já existe) — mas um arquivo novo com JOSEMARIA entra como Mercado
    const novo: EntradaImportacao = {
      arquivo: "x.csv",
      tipo: "cartao",
      formato: "csv",
      faturaAberta: false,
      transacoes: [{ data: "2026-10-25", descricaoOriginal: "PAG*JOSEMARIA", valorCentavos: -3300, ignorarNoTotal: false }],
    };
    await importar(novo);
    const todos = await listarTransacoes({ mes: "2026-10", busca: "josemaria" });
    expect(todos).toHaveLength(2);
    expect(todos.every((t) => t.categoriaId === mercado)).toBe(true);
  });

  it("a regra reaplica só em quem está sem categoria", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const [p1] = await listarTransacoes({ mes: "2026-10", busca: "colchoes" });
    const compras = await idCategoria("Compras");
    const r = await trocarCategoria(p1.id, { categoriaId: compras, criarRegra: { padrao: "exemplo" } });
    // "EXEMPLO" casa com Passagens Exemplo e Estorno Loja Exemplo (sem categoria) e com 99food Bar Exemplo (já Delivery: não muda)
    expect(r.aplicadaEm).toBe(2);
    const [bar] = await listarTransacoes({ mes: "2026-10", busca: "bar exemplo" });
    expect(bar.categoriaNome).toBe("Delivery");
  });

  it("alcance: 'só nos próximos' cria a regra sem mexer nos antigos; 'só nos que já existem' não cria regra", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const compras = await idCategoria("Compras");
    const antes = (await listarRegras()).length;
    const [p1] = await listarTransacoes({ mes: "2026-10", busca: "colchoes" });

    const proximos = await trocarCategoria(p1.id, { categoriaId: compras, criarRegra: { padrao: "exemplo", alcance: "proximos" } });
    expect(proximos).toEqual({ encontrada: true, aplicadaEm: 0, meses: 0 });
    expect((await listarRegras()).length).toBe(antes + 1);
    const [passagens] = await listarTransacoes({ mes: "2026-10", busca: "passagens" });
    expect(passagens.categoriaId).toBeNull();

    await excluirRegra((await listarRegras())[0].id);
    const existentes = await trocarCategoria(p1.id, { categoriaId: compras, criarRegra: { padrao: "exemplo", alcance: "existentes" } });
    expect(existentes).toMatchObject({ aplicadaEm: 2, meses: 1 });
    expect((await listarRegras()).length).toBe(antes); // nenhuma regra nova
  });

  it("prévia do trecho: conta os gastos sem categoria que ele pegaria, em quantos meses (sem gravar nada)", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const [p1] = await listarTransacoes({ mes: "2026-10", busca: "colchoes" });
    expect(await previaDaRegra("exemplo", p1.id)).toEqual({ gastos: 2, meses: 1 });
    expect(await previaDaRegra("exemplo", null)).toEqual({ gastos: 3, meses: 1 }); // com o próprio
    expect(await previaDaRegra("nada parecido", null)).toEqual({ gastos: 0, meses: 0 });
    expect(await previaDaRegra("z", null)).toBeNull();
    const [depois] = await listarTransacoes({ mes: "2026-10", busca: "colchoes" });
    expect(depois.categoriaId).toBeNull();
  });

  it("categorizar em lote: agrupa todos os meses, categoriza o grupo inteiro e cria a regra", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    await importar(entrada("nubank-conta-exemplo.csv"));
    const total = await totalPendentes();
    const grupos = await gruposPendentes();
    expect(grupos.reduce((s, g) => s + g.quantidade, 0)).toBe(total);
    const pix = grupos.find((g) => g.padrao === "M SILVA");
    expect(pix).toMatchObject({ quantidade: 1, transferencia: true, exemplo: "Pix para M SILVA" });

    const lazer = await idCategoria("Lazer");
    expect(await categorizarGrupo({ padrao: "M SILVA", categoriaId: lazer })).toEqual({ gastos: 1, meses: 1 });
    expect((await gruposPendentes()).find((g) => g.padrao === "M SILVA")).toBeUndefined();
    expect(await totalPendentes()).toBe(total - 1);
    expect((await listarRegras()).find((r) => r.padrao === "M SILVA")).toMatchObject({ categoriaNome: "Lazer" });
    await expect(categorizarGrupo({ padrao: "x", categoriaId: lazer })).rejects.toBeInstanceOf(PadraoInvalido);
  });

  it("padrão curto demais é recusado", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const [t] = await listarTransacoes({ mes: "2026-10", busca: "loja do ze" });
    await expect(trocarCategoria(t.id, { categoriaId: 1, criarRegra: { padrao: "z" } })).rejects.toBeInstanceOf(PadraoInvalido);
  });

  it("apagar regra", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const [r] = await listarRegras();
    expect(await excluirRegra(r.id)).toBe(true);
    expect((await listarRegras()).find((x) => x.id === r.id)).toBeUndefined();
    expect(await excluirRegra(r.id)).toBe(false);
  });
});

describe("histórico e exportação", () => {
  it("'Quanto sobrou por mês' traz 6 meses, do mais antigo ao atual, iguais ao resumo de cada mês", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    await importar(entrada("nubank-conta-exemplo.csv"));
    const r = await resumoParaTela("2026-11");
    expect(r.historico.map((h) => h.mes)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(r.historico.find((h) => h.mes === "2026-10")).toEqual({ mes: "2026-10", sobrouCentavos: 477, temDados: true });
    expect(r.historico.find((h) => h.mes === "2026-11")?.temDados).toBe(false);
    expect((await resumoParaTela("2026-10")).totais.sobrouCentavos).toBe(477);
  });

  it("CSV com todas as transações, decifradas", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const csv = gerarCsv(await todasAsTransacoes());
    const linhas = csv.trim().split("\r\n");
    expect(linhas).toHaveLength(16); // cabeçalho + 15
    expect(csv).toContain("31/10/2026;2026-10;iFood - NuPay;Delivery;Nubank cartão;-78,90;regra;sim");
    expect(csv).toContain(";Pagamento recebido;Sem categoria;Nubank cartão;3120,45;regra;não");
  });
});

describe("excluir categoria", () => {
  async function preparar() {
    await importar(entrada("nubank-exemplo.csv"));
    const { id } = await criarCategoria({ nome: "Teste Excluir", tipo: "variavel" });
    const netflix = (await listarTransacoes({ mes: "2026-10" })).find((t) => t.descricaoOriginal === "Netflix.com")!;
    await trocarCategoria(netflix.id, { categoriaId: id, criarRegra: { padrao: "NETFLIX" } });
    await admin`update transacoes set alternativas_ia = ${[id, 2]} where id = (select min(id) from transacoes)`;
    return { id, netflixId: netflix.id };
  }

  it("move os lançamentos e as regras para a categoria escolhida e limpa as alternativas da IA", async () => {
    const { id, netflixId } = await preparar();
    const lazer = await idCategoria("Lazer");
    expect((await listarCategoriasCompletas()).find((c) => c.id === id)?.quantidadeGastos).toBe(1);

    expect(await excluirCategoria(id, lazer)).toEqual({ encontrada: true, movidos: 1 });
    expect((await listarTransacoes({ mes: "2026-10" })).find((t) => t.id === netflixId)).toMatchObject({ categoriaNome: "Lazer" });
    expect((await listarRegras()).find((r) => r.padrao === "NETFLIX")?.categoriaNome).toBe("Lazer");
    expect((await admin`select count(*)::int as n from transacoes where ${id} = any(alternativas_ia)`)[0].n).toBe(0);
    expect((await listarCategoriasCompletas()).some((c) => c.id === id)).toBe(false);
  });

  it("sem destino: lançamentos ficam sem categoria (Para revisar) e as regras dela são apagadas", async () => {
    const { id, netflixId } = await preparar();
    await excluirCategoria(id, null);
    expect((await listarTransacoes({ mes: "2026-10" })).find((t) => t.id === netflixId)?.categoriaId).toBeNull();
    expect((await listarRegras()).some((r) => r.padrao === "NETFLIX")).toBe(false);
  });

  it("Investimentos/Reserva é protegida; destino igual à própria ou inexistente é recusado; id inexistente não acha", async () => {
    await expect(excluirCategoria(await idCategoria("Investimentos/Reserva"), null)).rejects.toBeInstanceOf(CategoriaProtegida);
    const { id } = await criarCategoria({ nome: "Teste Destino", tipo: "variavel" });
    await expect(excluirCategoria(id, id)).rejects.toBeInstanceOf(DestinoInvalido);
    await expect(excluirCategoria(id, 999999)).rejects.toBeInstanceOf(DestinoInvalido);
    expect((await listarCategoriasCompletas()).some((c) => c.id === id)).toBe(true); // nada mudou
    expect(await excluirCategoria(999999, null)).toEqual({ encontrada: false, movidos: 0 });
  });
});
