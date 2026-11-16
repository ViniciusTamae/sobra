import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { estadoSync, parcelasDoBanco, saldosDasContas, sincronizar } from "@/lib/sync";
import { faturaDoMes } from "@/lib/resumo";
import { trocarCategoria } from "@/lib/transacoes";
import { _esquecerChave } from "@/lib/pluggy";
import { diasAntes, vencimentoDaCompra } from "@/lib/pluggy-mapa";
import { hojeSP } from "@/lib/format";
import { db } from "@/lib/db";

// Sincronização (Parte 6) com o Pluggy simulado (fetch trocado): nunca chama o Pluggy de verdade.

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

type Tx = { id: string; description: string; amount: number; amountInAccountCurrency?: number; date: string; type?: string; paymentData?: unknown };
type Cenario = {
  item?: Record<string, unknown>;
  auth?: number;
  cartao?: Tx[];
  conta?: Tx[];
  vencimentoAberta?: string | null;
  bills?: { id: string; dueDate: string }[];
  itau?: Tx[];
  saldoNubank?: number;
};
let cenario: Cenario = {};
const pedidos: string[] = [];
/** dateFrom pedido por conta do Pluggy (para conferir o histórico completo na 1ª vez). */
const desdes: Record<string, string[]> = {};

const json = (status: number, obj: unknown) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

function pluggyFalso(url: string | URL | Request, init?: RequestInit) {
  const u = new URL(String(url));
  pedidos.push(u.pathname);
  if (u.pathname === "/auth") return json(cenario.auth ?? 200, { apiKey: "k" });
  if ((init?.headers as Record<string, string>)?.["X-API-KEY"] !== "k") return json(403, {});
  if (u.pathname === "/items/item-1") return json(200, { id: "item-1", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: "2026-11-15T08:00:00Z", consentExpiresAt: "2027-06-01T00:00:00Z", ...cenario.item });
  if (u.pathname === "/items/item-2") return json(200, { id: "item-2", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: "2026-11-15T08:00:00Z", consentExpiresAt: "2027-05-01T00:00:00Z" });
  if (u.pathname === "/accounts" && u.searchParams.get("itemId") === "item-2")
    return json(200, { results: [{ id: "b2", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "itau", balance: 250 }] });
  if (u.pathname === "/accounts")
    return json(200, {
      results: [
        { id: "c1", type: "CREDIT", subtype: "CREDIT_CARD", name: "platinum", creditData: { balanceDueDate: cenario.vencimentoAberta ?? null } },
        { id: "b1", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Nu Pagamentos S.A. - Instituição de Pagamento", balance: cenario.saldoNubank ?? 1234.56 },
        { id: "s1", type: "BANK", subtype: "SAVINGS_ACCOUNT", name: "Nu Pagamentos S.A." },
      ],
    });
  if (u.pathname === "/bills") return json(200, { results: cenario.bills ?? [] });
  if (u.pathname === "/v2/transactions") {
    const conta = u.searchParams.get("accountId") ?? "";
    (desdes[conta] ??= []).push(u.searchParams.get("dateFrom") ?? "");
    const r = conta === "c1" ? cenario.cartao : conta === "b1" ? cenario.conta : conta === "b2" ? cenario.itau : [];
    return json(200, { results: r ?? [], next: null });
  }
  return json(404, {});
}

function csv(nomeArquivo: string): EntradaImportacao {
  const r = lerExtrato(nomeArquivo, readFileSync(new URL("../fixtures/nubank-exemplo.csv", import.meta.url), "utf8"));
  return { arquivo: nomeArquivo, tipo: r.tipo, formato: r.formato, faturaAberta: false, vencimento: r.vencimento, transacoes: r.transacoes };
}

const contar = async (sql = admin`select count(*)::int as n from transacoes`) => (await sql)[0].n as number;
const dia = (n: number) => `${diasAntes(hojeSP(), n)}T00:00:00.000Z`;

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.PLUGGY_BASE_URL = "http://pluggy.falso";
  vi.stubGlobal("fetch", vi.fn(pluggyFalso));
});

beforeEach(async () => {
  process.env.PLUGGY_CLIENT_ID = "id";
  process.env.PLUGGY_CLIENT_SECRET = "segredo";
  process.env.PLUGGY_ITEM_ID = "item-1";
  delete process.env.CLOUDFLARE_ACCOUNT_ID; // IA desligada: o que as regras não pegam fica "sem categoria"
  cenario = {};
  pedidos.length = 0;
  for (const k of Object.keys(desdes)) delete desdes[k];
  _esquecerChave();
  await admin`truncate transacoes, importacoes, regras, fixos, sincronizacoes, compromissos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
  // Contas como no seed: só as do Nubank e Dinheiro, sem ligação com o Pluggy
  await admin`delete from contas where nome not in ('Nubank cartão', 'Nubank conta', 'Dinheiro')`;
  await admin`update contas set pluggy_hash = null, historico_completo = false`;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await admin`truncate transacoes, importacoes, regras, fixos, sincronizacoes, compromissos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
  // Saldos cifrados com a chave deste arquivo não podem sobrar para os outros
  await admin`update contas set saldo_cifrado = null, saldo_em = null, dia_vencimento = null`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

const CPF = { payer: { documentNumber: { value: "111.222.333-44" } }, receiver: { documentNumber: { value: "111.222.333-44" } } };

describe("vários bancos", () => {
  beforeEach(() => {
    process.env.PLUGGY_ITEM_ID = "item-1,item-2";
  });

  it("Itaú vira uma conta própria; o Nubank continua nas contas que já existiam", async () => {
    cenario = {
      conta: [{ id: "n1", description: "Mercado Exemplo", amount: -40, date: dia(2), type: "DEBIT" }],
      itau: [{ id: "i1", description: "Padaria Exemplo", amount: -12, date: dia(2), type: "DEBIT" }],
    };
    expect(await sincronizar("cron")).toMatchObject({ situacao: "ok", inseridas: 2, consentimentoAte: "2027-05-01T00:00:00Z" });
    const contas = await admin<{ nome: string; banco: string | null; tipo: string; ligada: boolean; n: number }[]>`
      select c.nome, c.banco, c.tipo, c.pluggy_hash is not null as ligada, count(t.id)::int as n
        from contas c left join transacoes t on t.conta_id = c.id group by c.id order by c.id`;
    expect(contas).toEqual([
      { nome: "Nubank cartão", banco: "Nubank", tipo: "cartao", ligada: true, n: 0 },
      { nome: "Nubank conta", banco: "Nubank", tipo: "conta", ligada: true, n: 1 },
      { nome: "Dinheiro", banco: null, tipo: "conta", ligada: false, n: 0 },
      { nome: "Itaú conta", banco: "Itaú", tipo: "conta", ligada: true, n: 1 },
    ]);
    // O id do Pluggy não fica em claro
    const [{ hash }] = await admin`select pluggy_hash as hash from contas where banco = 'Itaú'`;
    expect(hash).toMatch(/^[0-9a-f]{64}$/); // HMAC, não o id "b2"
    // De novo: nada duplica e não cria outra conta
    expect((await sincronizar("cron")).inseridas).toBe(0);
    expect(await contar(admin`select count(*)::int as n from contas`)).toBe(4);
    const e = await estadoSync();
    expect(e.bancos).toEqual([
      { banco: "Itaú", tipos: ["conta"] },
      { banco: "Nubank", tipos: ["conta", "cartao"] },
    ]);
  });

  it("cada conta (corrente e cartão) busca o histórico inteiro na 1ª vez; depois, só 30 dias", async () => {
    await sincronizar("cron");
    await sincronizar("cron");
    expect(desdes.b1).toEqual([diasAntes(hojeSP(), 365), diasAntes(hojeSP(), 30)]);
    expect(desdes.b2).toEqual([diasAntes(hojeSP(), 365), diasAntes(hojeSP(), 30)]);
    expect(desdes.c1).toEqual([diasAntes(hojeSP(), 365), diasAntes(hojeSP(), 30)]);
  });

  it("Pix do Nubank para o Itaú (mesmo CPF): nem gasto nem entrada; o resto conta normal", async () => {
    cenario = {
      conta: [
        { id: "n1", description: "Transferência enviada pelo Pix - EU MESMO", amount: -500, date: dia(3), type: "DEBIT", paymentData: CPF },
        { id: "n2", description: "Transferência recebida pelo Pix - CLIENTE EXEMPLO", amount: 2000, date: dia(3), type: "CREDIT", paymentData: { payer: { documentNumber: { value: "99.888.777/0001-66" } }, receiver: CPF.receiver } },
      ],
      itau: [
        { id: "i1", description: "PIX RECEBIDO EU MESMO", amount: 500, date: dia(3), type: "CREDIT", paymentData: CPF },
        { id: "i2", description: "Padaria Exemplo", amount: -12, date: dia(2), type: "DEBIT" },
      ],
    };
    await sincronizar("cron");
    const { listarTransacoes } = await import("@/lib/transacoes");
    const { filtrarVisao, resumirExtrato } = await import("@/lib/visoes");
    const meses = [...new Set([dia(3), dia(2)].map((d) => d.slice(0, 7)))];
    const lista = (await Promise.all(meses.map((mes) => listarTransacoes({ mes })))).flat();
    const transf = lista.filter((t) => t.entreContas);
    expect(transf.map((t) => [t.contaBanco, t.valorCentavos, t.ignorarNoTotal]).sort()).toEqual([
      ["Itaú", 50000, true],
      ["Nubank", -50000, true],
    ]);
    expect(filtrarVisao(lista, "entradas").map((t) => t.valorCentavos)).toEqual([200000]);
    expect(filtrarVisao(lista, "gastos").map((t) => t.valorCentavos)).toEqual([-1200]);
    expect(resumirExtrato(lista)).toMatchObject({ entrouCentavos: 200000, gastouCentavos: 1200, entreContasCentavos: 0 });
  });

  it("transferência que já veio pelo CSV do Nubank: o sync reconhece e marca a linha do arquivo", async () => {
    const r = lerExtrato("conta.csv", readFileSync(new URL("../fixtures/nubank-conta-exemplo.csv", import.meta.url), "utf8"));
    await importar({ arquivo: "conta.csv", tipo: r.tipo, formato: r.formato, faturaAberta: false, transacoes: r.transacoes });
    // "Transferência enviada pelo Pix - M SILVA" (10/10, −700,00): no Pluggy, com o seu CPF dos dois lados
    cenario.conta = [{ id: "n9", description: "Pix enviado", amount: -700, date: "2026-10-10T13:00:00.000Z", type: "DEBIT", paymentData: CPF }];
    expect((await sincronizar("cron")).inseridas).toBe(0);
    const [linha] = await admin`select entre_contas, ignorar_no_total from transacoes where data = '2026-10-10'`;
    expect(linha).toEqual({ entre_contas: true, ignorar_no_total: true });
  });

  it("guarda o saldo de cada conta corrente, cifrado, e atualiza a cada sync", async () => {
    expect(await saldosDasContas()).toEqual([]); // nada sincronizado ainda
    await sincronizar("cron");
    expect(await saldosDasContas()).toEqual([
      { banco: "Itaú", saldoCentavos: 25000, saldoEm: "2026-11-15T08:00:00.000Z" },
      { banco: "Nubank", saldoCentavos: 123456, saldoEm: "2026-11-15T08:00:00.000Z" },
    ]);
    const cifrados = await admin<{ saldo_cifrado: string }[]>`select saldo_cifrado from contas where saldo_cifrado is not null`;
    expect(cifrados).toHaveLength(2); // o cartão não tem saldo de conta
    for (const c of cifrados) expect(c.saldo_cifrado).toMatch(/^v1\./); // cifrado, nunca o número
    cenario.saldoNubank = -10.5;
    await sincronizar("cron");
    expect((await saldosDasContas()).find((c) => c.banco === "Nubank")?.saldoCentavos).toBe(-1050);
  });

  it("um banco com autorização vencida não impede o outro", async () => {
    cenario = { item: { status: "LOGIN_ERROR", error: { code: "USER_AUTHORIZATION_EXPIRED" } }, itau: [{ id: "i1", description: "Padaria Exemplo", amount: -12, date: dia(2), type: "DEBIT" }] };
    expect(await sincronizar("cron")).toMatchObject({ situacao: "reconectar", inseridas: 1 });
  });
});

describe("sincronizar", () => {
  it("grava cifrado, no mês da fatura, e rodar de novo não duplica", async () => {
    cenario = {
      vencimentoAberta: "2026-12-06",
      bills: [{ id: "f-nov", dueDate: "2026-11-06T00:00:00.000Z" }],
      cartao: [
        { id: "a", description: "Netflix.com", amount: 44.9, date: dia(1) },
        { id: "b", description: "Loja Fechada", amount: 10, date: dia(20), creditCardMetadata: { billId: "f-nov" } } as Tx,
      ],
      conta: [{ id: "c", description: "Transferência recebida", amount: 1500, date: dia(1), type: "CREDIT" }],
    };
    const r = await sincronizar("cron");
    expect(r).toMatchObject({ situacao: "ok", inseridas: 3, removidas: 0, erro: null, consentimentoAte: "2027-06-01T00:00:00Z" });
    expect(await sincronizar("manual")).toMatchObject({ situacao: "ok", inseridas: 0 });
    expect(await contar()).toBe(3);

    const linhas = await admin<{ mes_referencia: string; descricao_original_cifrada: string; ignorar_no_total: boolean; tipo: string }[]>`
      select t.mes_referencia, t.descricao_original_cifrada, t.ignorar_no_total, c.tipo from transacoes t join contas c on c.id = t.conta_id order by t.id`;
    expect(linhas.map((l) => [l.tipo, l.mes_referencia])).toEqual([
      ["cartao", vencimentoDaCompra(dia(1).slice(0, 10), 6).slice(0, 7)], // pela data e o dia 6
      ["cartao", "2026-11"], // pela fatura dela (billId)
      ["conta", dia(1).slice(0, 7)],
    ]);
    expect(linhas.every((l) => !l.descricao_original_cifrada.includes("Netflix"))).toBe(true);
    // Uma importação por conta com novidade; a do segundo sync (nada novo) não fica na lista
    const imps = await admin<{ formato: string; vencimento: string | null; fatura_aberta: boolean }[]>`
      select formato, to_char(vencimento, 'YYYY-MM-DD') as vencimento, fatura_aberta from importacoes order by id`;
    expect(imps).toEqual([
      { formato: "pluggy", vencimento: vencimentoDaCompra(hojeSP(), 6), fatura_aberta: true },
      { formato: "pluggy", vencimento: null, fatura_aberta: false },
    ]);
    // Cada execução registrada, sem nada sensível
    const s = await admin`select origem, situacao, inseridas from sincronizacoes order by id`;
    expect(s.map((x) => [x.origem, x.situacao, x.inseridas])).toEqual([
      ["cron", "ok", 3],
      ["manual", "ok", 0],
    ]);
  });

  it("fatura importada por CSV e depois o sync: as mesmas compras não entram de novo (descrição e data podem variar 1 dia)", async () => {
    await importar(csv("Nubank_2026-11-06.csv"));
    const antes = await contar();
    cenario.cartao = [
      { id: "x1", description: "IFOOD *NUPAY", amount: 78.9, date: "2026-11-01T00:00:00.000Z" }, // CSV: 31/10, outra descrição
      { id: "x2", description: "UBER TRIP", amount: 19.8, date: "2026-10-30T00:00:00.000Z" }, // CSV tem 2 corridas iguais
      { id: "x3", description: "UBER TRIP", amount: 19.8, date: "2026-10-30T00:00:00.000Z" },
      { id: "x4", description: "UBER TRIP", amount: 19.8, date: "2026-10-30T00:00:00.000Z" }, // a 3ª é nova
      { id: "x5", description: "Café Novo", amount: 12, date: "2026-11-02T00:00:00.000Z" },
    ];
    expect((await sincronizar("cron")).inseridas).toBe(2);
    expect(await contar()).toBe(antes + 2);
  });

  it("sync e depois o CSV da fatura: não duplica, e o vencimento do arquivo acerta o mês da linha do sync", async () => {
    cenario.cartao = [{ id: "y1", description: "NETFLIX", amount: 44.9, date: "2026-10-25T00:00:00.000Z" }];
    await sincronizar("cron");
    const [{ mes }] = await admin`select mes_referencia as mes from transacoes`;
    expect(mes).toBe("2026-10"); // sem fatura conhecida: mês da compra
    const r = await importar(csv("Nubank_2026-11-06.csv"));
    expect(r.existiam).toBeGreaterThanOrEqual(1);
    expect(r.mesCorrigido).toBe(1);
    const netflix = await admin`select t.mes_referencia from transacoes t join importacoes i on i.id = t.importacao_id where i.formato = 'pluggy'`;
    expect(netflix.map((x) => x.mes_referencia)).toEqual(["2026-11"]);
    const total = await contar();
    expect(total).toBe(r.inseridas + 1);
  });

  it("compra pendente que o Pluggy apagou sai daqui (só do sync, só com o item lido por inteiro)", async () => {
    await importar(csv("Nubank_2026-11-06.csv")); // linhas de arquivo nunca são apagadas pelo sync
    const doArquivo = await contar();
    cenario.cartao = [
      { id: "p1", description: "Posto Exemplo", amount: 100, date: dia(2) },
      { id: "p2", description: "Padaria Exemplo", amount: 23.5, date: dia(1) },
    ];
    await sincronizar("cron");
    expect(await contar()).toBe(doArquivo + 2);

    // O Pluggy recriou a pendente com outro id e outro valor
    cenario.cartao = [
      { id: "p1", description: "Posto Exemplo", amount: 100, date: dia(2) },
      { id: "p3", description: "Padaria Exemplo", amount: 25, date: dia(1) },
    ];
    // Item com leitura incompleta: não apaga nada (só insere)
    cenario.item = { executionStatus: "PARTIAL_SUCCESS" };
    expect(await sincronizar("cron")).toMatchObject({ inseridas: 1, removidas: 0 });
    cenario.item = {};
    expect(await sincronizar("cron")).toMatchObject({ inseridas: 0, removidas: 1 });
    expect(await contar()).toBe(doArquivo + 2);
  });

  it("parcelas futuras ficam guardadas (cifradas) como compromisso das próximas faturas, trocadas a cada sync", async () => {
    const futura = (dias: number) => `${diasAntes(hojeSP(), -dias)}T03:00:00.000Z`;
    cenario = {
      vencimentoAberta: "2026-12-06",
      cartao: [
        { id: "f1", description: "Loja Parcelada", amount: 50, date: futura(20) },
        { id: "f2", description: "Loja Parcelada", amount: 50, date: futura(50) },
      ],
    };
    await sincronizar("cron");
    const p = await parcelasDoBanco();
    expect(p.map((x) => x.centavos)).toEqual([5000, 5000]);
    expect(p.map((x) => x.mes)).toEqual([futura(20), futura(50)].map((d) => vencimentoDaCompra(d.slice(0, 10), 6).slice(0, 7)));
    const [linha] = await admin`select descricao_cifrada, valor_cifrado from compromissos limit 1`;
    expect(linha.descricao_cifrada).toMatch(/^v1\./);
    // Uma foi paga antes / o banco não manda mais: some
    cenario.cartao = [{ id: "f2", description: "Loja Parcelada", amount: 50, date: futura(50) }];
    await sincronizar("cron");
    expect(await parcelasDoBanco()).toHaveLength(1);
    expect(await contar()).toBe(0); // nenhuma virou gasto
  });

  it("parcelas futuras não entram (e as que entraram antes saem no próximo sync)", async () => {
    const futura = `${diasAntes(hojeSP(), -25)}T03:00:00.000Z`;
    cenario.cartao = [
      { id: "h1", description: "Loja Parcelada", amount: 50, date: dia(1) },
      { id: "h2", description: "Loja Parcelada", amount: 50, date: futura },
    ];
    expect((await sincronizar("cron")).inseridas).toBe(1);
    // Simula a linha futura gravada por uma versão antiga do sync: o próximo sync tira
    const [imp] = await admin`select id from importacoes where formato = 'pluggy'`;
    await admin`insert into transacoes (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, origem_categoria, precisa_revisao, ignorar_no_total, importacao_id, hash, mes_referencia)
                select ${futura.slice(0, 10)}, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, origem_categoria, precisa_revisao, ignorar_no_total, importacao_id, 'hash-futuro', mes_referencia
                  from transacoes where importacao_id = ${imp.id} limit 1`;
    expect(await sincronizar("cron")).toMatchObject({ inseridas: 0, removidas: 1 });
    expect(await contar()).toBe(1);
  });

  it("autorização vencida: 'reconectar', não lê nem apaga nada", async () => {
    cenario.cartao = [{ id: "z1", description: "Mercado Exemplo", amount: 30, date: dia(1) }];
    await sincronizar("cron");
    cenario.item = { status: "LOGIN_ERROR", executionStatus: "USER_AUTHORIZATION_EXPIRED", error: { code: "USER_AUTHORIZATION_EXPIRED" } };
    cenario.cartao = [];
    pedidos.length = 0;
    expect(await sincronizar("cron")).toMatchObject({ situacao: "reconectar", erro: "USER_AUTHORIZATION_EXPIRED", removidas: 0 });
    expect(pedidos).not.toContain("/v2/transactions");
    expect(await contar()).toBe(1);
    const e = await estadoSync();
    expect(e).toMatchObject({ configurada: true, ultima: { situacao: "reconectar" }, ultimaOk: { inseridas: 1 } });
  });

  it("o sync também avisa quando aparecem possíveis duplicados", async () => {
    cenario.cartao = [
      { id: "u1", description: "UBER* TRIP", amount: 19.8, date: dia(2) },
      { id: "u2", description: "Uber *Trip", amount: 19.8, date: dia(2) },
    ];
    expect(await sincronizar("manual")).toMatchObject({ situacao: "ok", inseridas: 2, duplicados: 1 });
  });

  it("Client ID/Secret errados: 'erro' com código curto, sem estourar", async () => {
    cenario.auth = 401;
    expect(await sincronizar("cron")).toMatchObject({ situacao: "erro", erro: "credenciais", inseridas: 0 });
  });

  it("sem configuração: 'desligada' e não chama ninguém", async () => {
    delete process.env.PLUGGY_ITEM_ID;
    expect(await sincronizar("cron")).toMatchObject({ situacao: "desligada" });
    expect(pedidos).toEqual([]);
    expect((await estadoSync()).configurada).toBe(false);
  });

  it("dois syncs ao mesmo tempo (cron e botão) não duplicam", async () => {
    cenario.cartao = [{ id: "d1", description: "Livraria Exemplo", amount: 60, date: dia(1) }];
    const [a, b] = await Promise.all([sincronizar("cron"), sincronizar("manual")]);
    expect(a.inseridas + b.inseridas).toBe(1);
    expect(await contar()).toBe(1);
  });
});

describe("fatura de um mês que não muda à toa", () => {
  const fatura = (linhas: [string, string, number][]): EntradaImportacao => ({
    arquivo: "Nubank_2026-11-06.csv",
    tipo: "cartao",
    formato: "csv",
    faturaAberta: false,
    vencimento: "2026-11-06",
    transacoes: linhas.map(([data, descricaoOriginal, valorCentavos]) => ({ data, descricaoOriginal, valorCentavos, ignorarNoTotal: false })),
  });
  const d = (n: number) => diasAntes(hojeSP(), n);

  it("compra em dólar: entra com o valor em reais (amountInAccountCurrency) e casa com a da fatura", async () => {
    await importar(fatura([[d(5), "Assinatura Exemplo", -5240]]));
    cenario.cartao = [{ id: "us1", description: "ASSINATURA EXEMPLO", amount: 10, amountInAccountCurrency: 52.4, date: dia(4) }];
    expect(await sincronizar("cron")).toMatchObject({ situacao: "ok", inseridas: 0 });
    expect(await contar()).toBe(1);
  });

  it("o banco corrige o valor de uma compra já gravada: a cópia que agora casa com a fatura sai (e a sua categoria fica)", async () => {
    await importar(fatura([[d(5), "Assinatura Exemplo", -5240]]));
    // Sync antigo: gravou o valor na moeda da compra (não casou com a fatura)
    cenario.cartao = [{ id: "us1", description: "ASSINATURA EXEMPLO", amount: 10, date: dia(4) }];
    expect((await sincronizar("cron")).inseridas).toBe(1);
    const [{ id: doSync }] = await admin`select t.id from transacoes t join importacoes i on i.id = t.importacao_id where i.formato = 'pluggy'`;
    const assinaturas = (await admin`select id from categorias where nome = 'Assinaturas'`)[0].id as number;
    await trocarCategoria(doSync as number, { categoriaId: assinaturas });

    // Agora em reais: casa com a da fatura; a cópia do sync sai, a categoria passa para a que fica e não volta
    cenario.cartao = [{ id: "us1", description: "ASSINATURA EXEMPLO", amount: 10, amountInAccountCurrency: 52.4, date: dia(4) }];
    expect((await sincronizar("cron")).inseridas).toBe(0);
    const linhas = await admin`select i.formato, t.categoria_id, t.origem_categoria from transacoes t join importacoes i on i.id = t.importacao_id`;
    expect(linhas).toEqual([{ formato: "csv", categoria_id: assinaturas, origem_categoria: "manual" }]);
    expect((await sincronizar("cron")).inseridas).toBe(0);
    expect(await contar()).toBe(1);
  });

  it("valor corrigido sem par no arquivo: só atualiza o valor", async () => {
    cenario.cartao = [{ id: "us2", description: "LOJA EXTERIOR EXEMPLO", amount: 10, date: dia(4) }];
    await sincronizar("cron");
    cenario.cartao = [{ id: "us2", description: "LOJA EXTERIOR EXEMPLO", amount: 10, amountInAccountCurrency: 53.1, date: dia(4) }];
    expect((await sincronizar("cron")).inseridas).toBe(0);
    const [{ valor_cifrado }] = await admin`select valor_cifrado from transacoes`;
    const { decifrarCentavos } = await import("@/lib/crypto");
    expect(decifrarCentavos(valor_cifrado as string, "transacoes.valor")).toBe(-5310);
  });

  it("mesmo nome e valor com 2 dias de diferença (data da compra × do lançamento) é a mesma compra", async () => {
    await importar(fatura([[d(5), "Farmacia Exemplo", -3000]]));
    cenario.cartao = [{ id: "f1", description: "FARMACIA EXEMPLO", amount: 30, date: dia(7) }];
    expect((await sincronizar("cron")).inseridas).toBe(0);
    // Outro nome com o mesmo valor 2 dias antes: é outra compra
    cenario.cartao = [{ id: "f2", description: "Padaria Exemplo", amount: 30, date: dia(7) }];
    expect((await sincronizar("cron")).inseridas).toBe(1);
  });

  it("o sync guarda o dia do vencimento: o texto da fatura de qualquer mês sai dele, aberta ou fechada pela data de hoje", async () => {
    cenario.vencimentoAberta = "2026-12-06T03:00:00.000Z";
    await sincronizar("cron");
    const [{ dia_vencimento }] = await admin`select dia_vencimento from contas where nome = 'Nubank cartão'`;
    expect(dia_vencimento).toBe(6);
    expect(await faturaDoMes("2027-01", "2026-12-20")).toEqual({ vencimento: "2027-01-06", fechamento: "2026-12-30", aberta: true });
    expect(await faturaDoMes("2027-01", "2026-12-30")).toMatchObject({ aberta: false });
    // A fatura importada manda no vencimento do mês dela
    await importar(fatura([[d(5), "Farmacia Exemplo", -3000]]));
    expect(await faturaDoMes("2026-11", "2026-11-16")).toEqual({ vencimento: "2026-11-06", fechamento: "2026-10-30", aberta: false });
  });
});
