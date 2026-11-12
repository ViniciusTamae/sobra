import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { localSupabase } from "../helpers/supabase-local";

const TABELAS = [
  "categorias",
  "contas",
  "importacoes",
  "transacoes",
  "regras",
  "analises",
  "configuracoes",
] as const;

const sb = localSupabase();
const admin = createClient<Database>(sb.url, sb.serviceRoleKey, { auth: { persistSession: false } });
const anon = createClient<Database>(sb.url, sb.anonKey, { auth: { persistSession: false } });

const EMAIL = `int-${Date.now()}@sobra.local`;
const SENHA = "senha-de-teste-123";
let logado: SupabaseClient<Database>;
let userId: string;

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: EMAIL,
    password: SENHA,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  logado = createClient<Database>(sb.url, sb.anonKey, { auth: { persistSession: false } });
  const { error: e2 } = await logado.auth.signInWithPassword({ email: EMAIL, password: SENHA });
  if (e2) throw e2;
});

afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("migration 0001_init", () => {
  it.each(TABELAS)("tabela %s existe", async (tabela) => {
    const { error } = await admin.from(tabela).select("*", { count: "exact", head: true });
    expect(error).toBeNull();
  });

  it("seed: categorias, 2 contas e meses_reserva = 6", async () => {
    const { data: cats } = await admin.from("categorias").select("nome, tipo");
    expect(cats?.length).toBe(15);
    expect(cats?.find((c) => c.nome === "Moradia")?.tipo).toBe("fixo");
    expect(cats?.find((c) => c.nome === "Receita PJ")?.tipo).toBe("receita");

    const { data: contas } = await admin.from("contas").select("nome").order("id");
    expect(contas?.map((c) => c.nome)).toEqual(["Nubank cartão", "Nubank conta"]);

    const { data: cfg } = await admin.from("configuracoes").select("valor").eq("chave", "meses_reserva").single();
    expect(cfg?.valor).toBe("6");
  });
});

describe("RLS", () => {
  it.each(TABELAS)("sem login, %s não devolve nenhuma linha", async (tabela) => {
    const { data } = await anon.from(tabela).select("*");
    expect(data ?? []).toEqual([]);
  });

  it("sem login, não consegue escrever", async () => {
    const { error } = await anon.from("regras").insert({ padrao: "INTRUSO", categoria_id: 1 });
    expect(error).not.toBeNull();
  });

  it("logado, lê as categorias", async () => {
    const { data, error } = await logado.from("categorias").select("nome");
    expect(error).toBeNull();
    expect(data?.length).toBe(15);
  });

  it("transacoes: hash único impede duplicar a mesma linha", async () => {
    const linha = {
      data: "2026-10-03",
      descricao_original: "IFOOD *RESTAURANTE X",
      descricao: "IFOOD RESTAURANTE X",
      valor_centavos: -4590,
      conta_id: 1,
      origem_categoria: "manual",
      hash: `teste-${Date.now()}`,
    };
    const a = await logado.from("transacoes").insert(linha).select("id").single();
    expect(a.error).toBeNull();
    const b = await logado.from("transacoes").insert(linha);
    expect(b.error?.code).toBe("23505");
    await admin.from("transacoes").delete().eq("id", a.data!.id);
  });
});
