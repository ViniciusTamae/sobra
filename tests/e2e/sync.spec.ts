import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";
import { CRON_SECRET_TESTE, PORTA_PLUGGY } from "../../playwright.config";

// Sincronização automática (Parte 6) contra o Pluggy falso (tests/e2e/pluggy-falso.mjs).

async function modoPluggy(modo: "normal" | "expirado") {
  await fetch(`http://localhost:${PORTA_PLUGGY}/__modo`, { method: "POST", body: JSON.stringify({ modo }) });
}

async function comBanco<T>(f: (admin: postgres.Sql) => Promise<T>): Promise<T> {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  try {
    return await f(admin);
  } finally {
    await admin.end();
  }
}

test.beforeEach(async () => {
  await modoPluggy("normal");
  await comBanco((a) => a`truncate transacoes, importacoes, regras, fixos, analises, sincronizacoes restart identity cascade`);
});

test.afterAll(() => modoPluggy("normal"));

test("Ajustes pelo menu → Sincronizar agora: os lançamentos entram uma vez só e aparecem em Gastos", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  const menu = page.getByRole("navigation", { name: "Principal" });
  await menu.getByRole("link", { name: "Ajustes" }).click();
  await expect(page).toHaveURL(/\/ajustes/);

  const painel = page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" });
  await expect(painel.getByText("Ainda não sincronizou. Roda sozinha todo dia às 6h.")).toBeVisible();

  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: 3 lançamentos novos.")).toBeVisible();
  await expect(painel.getByTestId("sync-linha")).toHaveText(/^Última: hoje às \d\d:\d\d · 3 lançamentos novos$/);

  // De novo: nada duplica
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: nada novo.")).toBeVisible();
  const linhas = await comBanco((a) => a<{ n: number; mes: string }[]>`
    select count(*)::int as n, max(mes_referencia) as mes from transacoes t join contas c on c.id = t.conta_id where c.tipo = 'cartao'`);
  expect(linhas[0].n).toBe(2);
  expect(await comBanco(async (a) => (await a`select count(*)::int as n from transacoes`)[0].n)).toBe(3);

  // A compra do cartão conta no mês da fatura aberta
  await page.goto(`/gastos?mes=${linhas[0].mes}`);
  await expect(page.getByText("Padaria Exemplo").filter({ visible: true }).first()).toBeVisible();
});

test("autorização vencida no Meu Pluggy: aviso para reconectar, sem erro", async ({ page }) => {
  await modoPluggy("expirado");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  const painel = page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" });
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByRole("alert")).toContainText("A autorização do Nubank no Meu Pluggy venceu ou foi revogada");
  expect(await comBanco(async (a) => (await a`select count(*)::int as n from transacoes`)[0].n)).toBe(0);
});

test("/api/sync: o cron só passa com o CRON_SECRET; o botão exige sessão", async ({ request }) => {
  expect((await request.get("/api/sync")).status()).toBe(401);
  expect((await request.get("/api/sync", { headers: { Authorization: "Bearer errado-errado-errado" } })).status()).toBe(401);
  expect((await request.post("/api/sync")).status()).toBe(401);
  const ok = await request.get("/api/sync", { headers: { Authorization: `Bearer ${CRON_SECRET_TESTE}` } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ situacao: "ok", inseridas: 3 });
  const [{ origem }] = await comBanco((a) => a<{ origem: string }[]>`select origem from sincronizacoes order by id desc limit 1`);
  expect(origem).toBe("cron");
});
