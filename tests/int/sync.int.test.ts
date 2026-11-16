import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { estadoSync, sincronizar } from "@/lib/sync";
import { _esquecerChave } from "@/lib/pluggy";
import { diasAntes } from "@/lib/pluggy-mapa";
import { hojeSP } from "@/lib/format";
import { db } from "@/lib/db";

// Sincronização (Parte 6) com o Pluggy simulado (fetch trocado): nunca chama o Pluggy de verdade.

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

type Tx = { id: string; description: string; amount: number; date: string; type?: string };
type Cenario = {
  item?: Record<string, unknown>;
  auth?: number;
  cartao?: Tx[];
  conta?: Tx[];
  vencimentoAberta?: string | null;
  bills?: { id: string; dueDate: string }[];
};
let cenario: Cenario = {};
const pedidos: string[] = [];

const json = (status: number, obj: unknown) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

function pluggyFalso(url: string | URL | Request, init?: RequestInit) {
  const u = new URL(String(url));
  pedidos.push(u.pathname);
  if (u.pathname === "/auth") return json(cenario.auth ?? 200, { apiKey: "k" });
  if ((init?.headers as Record<string, string>)?.["X-API-KEY"] !== "k") return json(403, {});
  if (u.pathname === "/items/item-1") return json(200, { id: "item-1", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: "2026-11-15T08:00:00Z", consentExpiresAt: "2027-06-01T00:00:00Z", ...cenario.item });
  if (u.pathname === "/accounts")
    return json(200, {
      results: [
        { id: "c1", type: "CREDIT", subtype: "CREDIT_CARD", creditData: { balanceDueDate: cenario.vencimentoAberta ?? null } },
        { id: "b1", type: "BANK", subtype: "CHECKING_ACCOUNT" },
        { id: "s1", type: "BANK", subtype: "SAVINGS_ACCOUNT" },
      ],
    });
  if (u.pathname === "/bills") return json(200, { results: cenario.bills ?? [] });
  if (u.pathname === "/v2/transactions") {
    const conta = u.searchParams.get("accountId");
    return json(200, { results: conta === "c1" ? (cenario.cartao ?? []) : conta === "b1" ? (cenario.conta ?? []) : [], next: null });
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
  _esquecerChave();
  await admin`truncate transacoes, importacoes, regras, fixos, sincronizacoes restart identity cascade`;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await admin`truncate transacoes, importacoes, regras, fixos, sincronizacoes restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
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
      ["cartao", "2026-12"],
      ["cartao", "2026-11"],
      ["conta", dia(1).slice(0, 7)],
    ]);
    expect(linhas.every((l) => !l.descricao_original_cifrada.includes("Netflix"))).toBe(true);
    // Uma importação por conta com novidade; a do segundo sync (nada novo) não fica na lista
    const imps = await admin<{ formato: string; vencimento: string | null; fatura_aberta: boolean }[]>`
      select formato, to_char(vencimento, 'YYYY-MM-DD') as vencimento, fatura_aberta from importacoes order by id`;
    expect(imps).toEqual([
      { formato: "pluggy", vencimento: "2026-12-06", fatura_aberta: true },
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
