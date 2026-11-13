import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin.end();
});

test("seletor de mês: setas, grade do ano, teclado e fechar", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures/nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/gastos?mes=2026-10");
  const botao = page.getByRole("button", { name: /^Mês: Outubro 2026/ });
  await expect(botao).toBeVisible();

  // Setas: mês anterior e próximo
  await page.getByRole("button", { name: "Próximo mês: Novembro 2026" }).click();
  await expect(page).toHaveURL(/mes=2026-11/);
  await page.getByRole("button", { name: "Mês anterior: Outubro 2026" }).click();
  await expect(page).toHaveURL(/mes=2026-10/);

  // Grade: outubro marcado e com dados; escolher dezembro
  await page.getByRole("button", { name: /^Mês: Outubro 2026/ }).click();
  const painel = page.getByRole("dialog", { name: "Escolher mês" });
  await expect(painel).toBeVisible();
  await expect(painel.getByRole("gridcell", { name: "Outubro 2026, com dados" })).toHaveAttribute("aria-selected", "true");
  await expect(painel.getByRole("gridcell", { name: "Outubro 2026, com dados" })).toBeFocused();
  const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await painel.getByRole("gridcell", { name: "Dezembro 2026" }).click();
  await expect(page).toHaveURL(/mes=2026-12/);
  await expect(painel).toBeHidden();

  // Teclado: abre, ← ← volta para outubro, Enter escolhe
  await page.getByRole("button", { name: /^Mês: Dezembro 2026/ }).click();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("gridcell", { name: "Outubro 2026, com dados" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/mes=2026-10/);

  // Ano anterior e Esc fecha devolvendo o foco
  await page.getByRole("button", { name: /^Mês: Outubro 2026/ }).click();
  await page.getByRole("button", { name: "Ano anterior: 2025" }).click();
  await expect(page.getByRole("grid", { name: "Meses de 2025" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Escolher mês" })).toBeHidden();
  await expect(page.getByRole("button", { name: /^Mês: Outubro 2026/ })).toBeFocused();

  // Clicar fora fecha
  await page.getByRole("button", { name: /^Mês: Outubro 2026/ }).click();
  await page.getByRole("heading", { name: "Gastos", level: 1 }).click();
  await expect(page.getByRole("dialog", { name: "Escolher mês" })).toBeHidden();
});

test("Mês e Gastos abrem sempre no mês de hoje, mesmo com dados em outro mês", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures/nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  const hoje = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", month: "long", year: "numeric" }).format(new Date());
  const nome = hoje.replace(" de ", " ").replace(/^./, (c) => c.toUpperCase()); // "novembro de 2026" → "Novembro 2026"
  for (const url of ["/", "/gastos"]) {
    await page.goto(url);
    await expect(page.getByRole("button", { name: new RegExp(`^Mês: ${nome}`) })).toBeVisible();
  }
});
