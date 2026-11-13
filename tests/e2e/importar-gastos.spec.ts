import { expect, test } from "@playwright/test";
import postgres from "postgres";
import path from "node:path";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

const fixture = (nome: string) => path.resolve("tests/fixtures", nome);

// Cada teste começa com o banco de testes sem transações (nunca o banco do app).
test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin.end();
});

test("importar a fatura: prévia, confirmar e reimportar sem duplicar", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");

  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await expect(page.getByText("Fatura do cartão Nubank · 15 linhas")).toBeVisible();

  const previa = page.locator("dl").first();
  await expect(previa).toContainText("11novos");
  await expect(previa).toContainText("0já existem");
  await expect(previa).toContainText("4sem categoria");
  if (!isMobile) await expect(page.getByText("novos · R$ 2.320,23")).toBeVisible();

  // Nada foi salvo ainda
  await page.goto("/gastos?mes=2026-10");
  await expect(page.getByText("Nenhum gasto aqui.")).toBeVisible();

  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await page.getByRole("button", { name: "Importar 15 gastos" }).click();
  await expect(page.getByRole("status")).toContainText("15 transações importadas");

  // De novo: tudo já existe
  await page.getByRole("button", { name: "Importar outro" }).click();
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await expect(page.locator("dl").first()).toContainText("15já existem");
  await expect(page.getByRole("button", { name: "Nada novo" })).toBeDisabled();
  await expect(page.getByText("Os 15 que já existem são ignorados")).toBeVisible();
});

test("arquivo que não é extrato mostra erro claro", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "planilha.csv", mimeType: "text/csv", buffer: Buffer.from("nome,idade\nAna,30\n") });
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Não reconheci este CSV");
});

test("gastos: total, filtro, busca, lançar na mão e excluir", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await page.getByRole("button", { name: "Importar 15 gastos" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");
  await expect(page.getByText(isMobile ? "R$ 2.285 saíram" : "Neste filtro · 13 gastos")).toBeVisible();
  await expect(lista.getByText("iFood - NuPay").first()).toBeVisible();

  // Filtro por categoria
  await page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Delivery" }).click();
  await expect(page).toHaveURL(/categoria=\d+/);
  await expect(lista.getByText("iFood - NuPay").first()).toBeVisible();
  await expect(lista.getByText("Fiap")).toHaveCount(0);

  // Sem categoria
  await page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Para revisar" }).click();
  await expect(page).toHaveURL(/categoria=sem/);
  await expect(lista.getByText("Pag*Loja do Ze").first()).toBeVisible();
  await page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Todos" }).click();
  await expect(page).not.toHaveURL(/categoria=/);

  // Busca
  await page.getByPlaceholder("Buscar por descrição").fill("uber");
  await expect(page).toHaveURL(/busca=uber/);
  await expect(lista.getByText("Uber *Trip")).toHaveCount(2);
  await expect(lista.getByText("Fiap")).toHaveCount(0);
  await page.getByPlaceholder("Buscar por descrição").fill("");
  await expect(page).not.toHaveURL(/busca=/);

  // + Gasto
  await page.getByRole("button", { name: "+ Gasto" }).filter({ visible: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Lançar na mão" });
  await dialogo.getByLabel("Valor (R$)").fill("42,50");
  await dialogo.getByLabel("Descrição").fill("Feira de domingo");
  await dialogo.getByLabel("Data").fill("2026-10-20");
  await dialogo.getByLabel("Categoria").selectOption({ label: "Mercado" });
  await dialogo.getByRole("button", { name: "Salvar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(lista.getByText("Feira de domingo")).toBeVisible();
  await expect(page.getByText(isMobile ? "R$ 2.328 saíram" : "Neste filtro · 14 gastos")).toBeVisible();

  // Excluir
  await lista.getByText("Feira de domingo").click();
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });
  await expect(detalhes).toContainText("R$ 42,50");
  await expect(detalhes).toContainText("Lançado na mão");
  await detalhes.getByRole("button", { name: "Excluir" }).click();
  await detalhes.getByRole("button", { name: "Excluir de vez" }).click();
  await expect(detalhes).toBeHidden();
  await expect(lista.getByText("Feira de domingo")).toHaveCount(0);
});

test("API de transações exige sessão e valida a entrada", async ({ page, request }) => {
  expect((await request.post("/api/transacoes", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/importar/previa", { data: {} })).status()).toBe(401);
  expect((await request.delete("/api/transacoes/1")).status()).toBe(401);

  await entrar(page, EMAIL_TESTE);
  const api = page.request;
  expect((await api.get("/api/transacoes?mes=2026-13")).status()).toBe(400);
  expect((await api.post("/api/transacoes", { data: { descricao: "x" } })).status()).toBe(400);
  expect((await api.delete("/api/transacoes/abc")).status()).toBe(400);
  expect((await api.delete("/api/transacoes/999999")).status()).toBe(404);
  const r = await api.get("/api/transacoes?mes=2026-10");
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ transacoes: [], resumo: { quantidadeGastos: 0 } });
});

test("clicar em filtros e digitar rápido não desfaz o clique", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await page.getByRole("button", { name: "Importar 15 gastos" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/gastos?mes=2026-10");
  const chips = page.getByRole("group", { name: "Filtrar por categoria" });
  // Sem esperar a navegação entre as ações:
  await chips.getByRole("button", { name: "Para revisar" }).click();
  await chips.getByRole("button", { name: "Todos" }).click();
  await page.getByPlaceholder("Buscar por descrição").fill("uber");

  await expect(page).toHaveURL(/busca=uber/);
  await expect(page).not.toHaveURL(/categoria=/);
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");
  await expect(lista.getByText("Uber *Trip")).toHaveCount(2);
  await expect(chips.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
});
