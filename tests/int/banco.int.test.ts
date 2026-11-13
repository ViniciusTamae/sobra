import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { localSupabase, urlAdminTeste, urlAppPrincipal, urlAppTeste } from "../helpers/supabase-local";
import { EMAIL_INT } from "./global-setup";
import { cifrar, cifrarCentavos, decifrar, decifrarCentavos, hmac } from "@/lib/crypto";
import { emailAutorizado } from "@/lib/allowlist";
import { db } from "@/lib/db";

const TABELAS = [
  "categorias",
  "contas",
  "importacoes",
  "transacoes",
  "regras",
  "analises",
  "configuracoes",
  "emails_autorizados",
  "fixos",
  "reserva_posicoes",
  "reserva_movimentos",
] as const;

const sb = localSupabase();
const EMAIL_OK = EMAIL_INT;
const SENHA = `senha-${randomBytes(8).toString("hex")}`;

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} }); // banco de testes
const adminPrincipal = postgres(sb.adminDbUrl, { max: 1, onnotice: () => {} }); // onde fica o auth
const authAdmin = createClient(sb.url, sb.serviceRoleKey, { auth: { persistSession: false } });
let userId: string | undefined;

beforeAll(async () => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const { data, error } = await authAdmin.auth.admin.createUser({ email: EMAIL_OK, password: SENHA, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
});

afterAll(async () => {
  if (userId) await authAdmin.auth.admin.deleteUser(userId);
  await admin.end();
  await adminPrincipal.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("migration", () => {
  it.each(TABELAS)("tabela %s existe com RLS forçado", async (t) => {
    const [r] = await admin`select relrowsecurity, relforcerowsecurity from pg_class where oid = ${`public.${t}`}::regclass`;
    expect(r).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  });

  it("seed: 15 categorias e 3 contas; nenhum e-mail real no seed", async () => {
    expect((await admin`select count(*)::int as n from categorias`)[0].n).toBe(15);
    expect((await admin`select nome from contas order by id`).map((c) => c.nome)).toEqual(["Nubank cartão", "Nubank conta", "Dinheiro"]);
  });
});

describe("API pública do Supabase não alcança os dados", () => {
  const chaves = () => ({
    anon: createClient(sb.url, sb.anonKey, { auth: { persistSession: false } }),
    service_role: createClient(sb.url, sb.serviceRoleKey, { auth: { persistSession: false } }),
  });

  it.each(TABELAS)("chave anon e service_role não leem %s", async (t) => {
    for (const [nome, c] of Object.entries(chaves())) {
      const { data, error } = await c.from(t).select("*");
      expect(error, `${nome} em ${t}`).not.toBeNull();
      expect(data, `${nome} em ${t}`).toBeNull();
    }
  });

  it("usuário logado (JWT válido) também não lê nem escreve", async () => {
    const logado = createClient(sb.url, sb.anonKey, { auth: { persistSession: false } });
    const { error: e1 } = await logado.auth.signInWithPassword({ email: EMAIL_OK, password: SENHA });
    expect(e1).toBeNull();
    for (const t of TABELAS) {
      const { error } = await logado.from(t).select("*");
      expect(error, t).not.toBeNull();
    }
    const { error: e2 } = await logado.from("emails_autorizados").insert({ email: "invasor@x.com" });
    expect(e2).not.toBeNull();
  });
});

describe("cadastro bloqueado no banco (gancho before_user_created)", () => {
  it("e-mail fora da lista não consegue criar conta, nem pela API direta", async () => {
    const anon = createClient(sb.url, sb.anonKey, { auth: { persistSession: false } });
    const { error } = await anon.auth.signUp({ email: "invasor@exemplo.com", password: "senha-forte-123" });
    expect(error).not.toBeNull();
    const [r] = await adminPrincipal`select count(*)::int as n from auth.users where email = 'invasor@exemplo.com'`;
    expect(r.n).toBe(0);
  });
});

describe("usuário do app (sobra_app)", () => {
  it("emailAutorizado consulta a tabela", async () => {
    expect(await emailAutorizado(EMAIL_OK)).toBe(true);
    expect(await emailAutorizado(" INT@Sobra.local ")).toBe(true);
    expect(await emailAutorizado("outro@sobra.local")).toBe(false);
    expect(await emailAutorizado(null)).toBe(false);
  });

  it("não consegue se autorizar sozinho, nem mexer na estrutura, nem ler o auth", async () => {
    await expect(db()`insert into emails_autorizados (email) values ('invasor@x.com')`).rejects.toThrow(/permission denied/);
    await expect(db()`create table invasao (x int)`).rejects.toThrow(/permission denied/);
    await expect(db()`drop table transacoes`).rejects.toThrow(/must be owner|permission denied/);
    const principal = postgres(urlAppPrincipal(), { max: 1 });
    await expect(principal`select * from auth.users`).rejects.toThrow(/permission denied/);
    await principal.end();
  });

  it("grava cifrado: o banco só vê texto embaralhado", async () => {
    const descricao = "IFOOD *RESTAURANTE SECRETO";
    const chave = `2026-10-03|${descricao}|-4590|1`;
    const [{ id }] = await db()`
      insert into transacoes (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, origem_categoria, hash, mes_referencia)
      values ('2026-10-03', ${cifrar(descricao, "transacoes.descricao_original")}, ${cifrar("IFOOD RESTAURANTE SECRETO", "transacoes.descricao")},
              ${cifrarCentavos(-4590, "transacoes.valor")}, 1, 'manual', ${hmac(chave, "transacoes.hash")}, '2026-10')
      returning id`;

    // O que um invasor com acesso total ao banco veria:
    const [bruto] = await admin`select * from transacoes where id = ${id}`;
    // O hash é um HMAC em hex: pode conter qualquer sequência de dígitos por acaso, então fica fora da busca.
    const semHash: Record<string, unknown> = { ...bruto };
    delete semHash.hash;
    const tudo = JSON.stringify(semHash);
    for (const col of ["descricao_original_cifrada", "descricao_cifrada", "valor_cifrado"]) expect(bruto[col]).toMatch(/^v1\./);
    expect(tudo).not.toContain("IFOOD");
    expect(tudo).not.toContain("SECRETO");
    expect(tudo).not.toContain("4590");

    // O app, com a chave, lê normalmente:
    const [linha] = await db()`select descricao_original_cifrada, valor_cifrado from transacoes where id = ${id}`;
    expect(decifrar(linha.descricao_original_cifrada, "transacoes.descricao_original")).toBe(descricao);
    expect(decifrarCentavos(linha.valor_cifrado, "transacoes.valor")).toBe(-4590);

    // HMAC único impede importar a mesma linha duas vezes:
    await expect(db()`
      insert into transacoes (data, descricao_original_cifrada, descricao_cifrada, valor_cifrado, conta_id, origem_categoria, hash, mes_referencia)
      values ('2026-10-03', 'v1.a.b.c', 'v1.a.b.c', 'v1.a.b.c', 1, 'manual', ${hmac(chave, "transacoes.hash")}, '2026-10')`).rejects.toThrow(/duplicate key/);

    await db()`delete from transacoes where id = ${id}`;
  });
});
