import { expect, test } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// Categorizar em lote: alcançável pelo menu (Gastos → "Categorizar em lote") no celular e no computador.

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin.end();
});

test("banco vazio: Gastos não mostra o botão e a tela diz que está tudo certo", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" }).click();
  await expect(page.getByRole("link", { name: /Categorizar em lote/ })).toHaveCount(0);
  await page.goto("/gastos/categorizar");
  await expect(page.getByRole("heading", { name: "Categorizar em lote", level: 1 })).toBeVisible();
  await expect(page.getByTestId("lote-resumo")).toHaveText("Nada sem categoria. Tudo certo por aqui.");
});

test("pelo menu: um grupo inteiro (Pix para pessoa, regra pelo nome) entra na categoria de uma vez", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  for (const f of ["nubank-exemplo.csv", "nubank-conta-exemplo.csv"]) {
    await page.goto("/importar");
    await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve(`tests/fixtures/${f}`));
    await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
    await expect(page.getByRole("status")).toBeVisible();
  }

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" }).click();
  const botao = page.getByRole("link", { name: /Categorizar em lote/ });
  const antes = Number((await botao.textContent())!.replace(/\D/g, ""));
  expect(antes).toBeGreaterThan(0);
  await botao.click();
  await expect(page).toHaveURL(/\/gastos\/categorizar$/);
  // O menu continua marcando Gastos
  await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" })).toHaveAttribute("aria-current", "page");

  const grupo = page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Pix para M SILVA" }) });
  await expect(grupo).toContainText("1 gasto · out/2026 · regra pelo nome, sem IA");
  await grupo.getByRole("button", { name: "Escolher categoria" }).click();
  await grupo.getByRole("button", { name: "Lazer" }).click();
  await expect(page.getByRole("status")).toHaveText("Pix para M SILVA → Lazer: 1 gasto de 1 mês, e os próximos também.");
  await expect(page.getByRole("heading", { name: "Pix para M SILVA" })).toHaveCount(0);

  // "Pular" só esconde
  const primeiro = page.getByRole("main").getByRole("listitem").first();
  const nome = await primeiro.getByRole("heading").textContent();
  await primeiro.getByRole("button", { name: "Pular" }).click();
  await expect(page.getByRole("heading", { name: nome!, exact: true })).toHaveCount(0);

  // De volta em Gastos: um a menos
  await page.getByRole("link", { name: "← Gastos" }).click();
  await expect(page.getByRole("link", { name: /Categorizar em lote/ })).toContainText(String(antes - 1));
});

test("Pix para a mesma pessoa escrito de jeitos diferentes: editar o trecho junta tudo de uma vez", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  // Extrato fictício da conta: dois Pix para o "Samuel" com nomes escritos diferente (viram dois grupos)
  const csv = [
    "Data,Valor,Identificador,Descrição",
    "05/09/2026,-150.00,b1b2c3d4-0001-4000-8000-000000000001,Transferência enviada pelo Pix - SAMUEL EXEMPLO - •••.111.222-•• - BANCO EXEMPLO (0001) Agência: 1 Conta: 1-1",
    "05/10/2026,-150.00,b1b2c3d4-0002-4000-8000-000000000002,Transferência enviada pelo Pix - SAMUEL PROFESSOR EXEMPLO - •••.111.222-•• - BANCO EXEMPLO (0001) Agência: 1 Conta: 1-1",
  ].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "conta.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/gastos/categorizar");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: /^Pix para SAMUEL/ })).toHaveCount(2);
  const grupo = main.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Pix para SAMUEL EXEMPLO" }) });
  await grupo.getByRole("button", { name: /^Editar trecho/ }).click();
  await grupo.getByLabel("Categorizar tudo que contém").fill("samuel");
  await expect(grupo.getByTestId("lote-previa")).toHaveText("Pega 2 gastos sem categoria em 2 meses.");
  await grupo.getByRole("button", { name: "Escolher categoria" }).click();
  await grupo.getByRole("button", { name: "Lazer" }).click();
  await expect(page.getByRole("status")).toContainText("2 gastos de 2 meses");
  await expect(main.getByRole("heading", { name: /^Pix para SAMUEL/ })).toHaveCount(0);
  await expect(page.getByTestId("lote-resumo")).toHaveText("Nada sem categoria. Tudo certo por aqui.");
});
