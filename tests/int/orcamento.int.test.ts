import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { sugerirOrcamentosComIA } from "@/lib/sugestao-orcamento";
import { db } from "@/lib/db";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

function entrada(fixture: string): EntradaImportacao {
  const r = lerExtrato(fixture, readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8"));
  return { arquivo: fixture, tipo: r.tipo, formato: r.formato, faturaAberta: false, transacoes: r.transacoes };
}

/** IA simulada: devolve `resposta` e guarda o que recebeu. */
function iaSimulada(resposta: (usuario: string) => unknown) {
  const recebidos: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const usuario = JSON.parse(String(init?.body)).messages.find((m: { role: string }) => m.role === "user").content;
      recebidos.push(usuario);
      return new Response(JSON.stringify({ success: true, result: { response: resposta(usuario) }, errors: [] }));
    }),
  );
  return recebidos;
}

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin`update categorias set orcamento_cifrado = null`;
  delete process.env.CLOUDFLARE_AI_TOKEN;
  process.env.CLOUDFLARE_ACCOUNT_ID = "conta";
  await importar(entrada("nubank-exemplo.csv")); // outubro (sem IA na importação)
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
});

describe("sugerir orçamentos", () => {
  it("IA desligada: valores e motivos do app; nada é gravado", async () => {
    const r = await sugerirOrcamentosComIA("2026-11");
    expect(r.meses).toEqual(["2026-10"]);
    const edu = r.sugestoes.find((s) => s.nome === "Educação")!;
    expect(edu).toMatchObject({ tipo: "fixo", base: "maior", sugeridoCentavos: 124000, motivoDaIA: false });
    expect(r.aviso).toMatch(/IA não configurada/);
    expect((await admin`select count(*)::int as n from categorias where orcamento_cifrado is not null`)[0].n).toBe(0);
  });

  it("IA ligada: motivo conferido entra; número inventado é trocado pelo do app; IA só recebe categorias e valores", async () => {
    process.env.CLOUDFLARE_AI_TOKEN = "token";
    const recebidos = iaSimulada(() => ({
      motivos: [
        { categoria: "Educação", motivo: "Educação é fixa: o maior mês foi R$ 1.234,56, e R$ 1.240 cobre esse valor." },
        { categoria: "Delivery", motivo: "Você gasta R$ 7.777 com delivery, corte pela metade." },
      ],
    }));
    const r = await sugerirOrcamentosComIA("2026-11");
    expect(r.sugestoes.find((s) => s.nome === "Educação")).toMatchObject({ motivoDaIA: true, sugeridoCentavos: 124000 });
    const delivery = r.sugestoes.find((s) => s.nome === "Delivery")!;
    expect(delivery.motivoDaIA).toBe(false);
    expect(delivery.motivo).not.toMatch(/7\.777/);
    expect(r.aviso).toMatch(/não passaram na conferência/);
    // Só nomes de categoria e números: nenhuma descrição de gasto
    expect(recebidos.join()).not.toMatch(/NETFLIX|IFOOD|FIAP|Drogasil/i);
  });

  it("IA com erro: continua com os motivos do app", async () => {
    process.env.CLOUDFLARE_AI_TOKEN = "token";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("erro", { status: 500 })));
    const r = await sugerirOrcamentosComIA("2026-11");
    expect(r.sugestoes.length).toBeGreaterThan(0);
    expect(r.sugestoes.every((s) => !s.motivoDaIA)).toBe(true);
  });
});
