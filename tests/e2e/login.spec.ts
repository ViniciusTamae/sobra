import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "./constantes";
import { contarEmails, entrar, pedirCodigo } from "./helpers";

test("e-mail fora da lista: resposta neutra e nenhum e-mail enviado", async ({ page }) => {
  const inicio = new Date(Date.now() - 1000);
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("intruso@exemplo.com");
  await page.getByRole("button", { name: "Receber código de acesso" }).click();
  // A tela é igual à de um e-mail autorizado (não revela quem tem acesso)…
  await expect(page.getByLabel("Código")).toBeVisible();
  await expect(page.getByText("Se este e-mail tiver acesso")).toBeVisible();
  // …mas nenhum código foi enviado.
  await page.waitForTimeout(1500);
  expect(await contarEmails("intruso@exemplo.com", inicio)).toBe(0);
  // E chutar um código não entra.
  await page.getByLabel("Código").fill("123456");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Código errado ou vencido");
});

test("código por e-mail: entra, navega pelas 4 abas e não volta para /entrar", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);

  const nav = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true });
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Mês" })).toHaveAttribute("aria-current", "page");

  for (const aba of ["Gastos", "Importar", "Ajustes"]) {
    await nav.getByRole("link", { name: aba }).click();
    await expect(page.getByRole("heading", { level: 1, name: aba })).toBeVisible();
    await expect(nav.getByRole("link", { name: aba })).toHaveAttribute("aria-current", "page");
  }

  // Celular: barra inferior; computador: menu lateral.
  const box = await nav.boundingBox();
  if (isMobile) expect(box!.y).toBeGreaterThan(700);
  else expect(box!.x).toBe(0);

  // Já logado, /entrar leva para o app.
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/$/);
});

test("código errado não entra", async ({ page }) => {
  await pedirCodigo(page, EMAIL_TESTE);
  await page.getByLabel("Código").fill("000000");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Código errado ou vencido");
  await expect(page).toHaveURL(/\/entrar/);
});

test("o link do e-mail também entra", async ({ page }) => {
  const { link } = await pedirCodigo(page, EMAIL_TESTE);
  await page.goto(link);
  await expect(page).toHaveURL(/\/$/);
  // Tela inicial (abre no mês de hoje: com ou sem dados nele)
  await expect(page.getByRole("link", { name: "Mês" }).filter({ visible: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("trocar e-mail volta para o primeiro passo", async ({ page }) => {
  await pedirCodigo(page, EMAIL_TESTE);
  await page.getByRole("button", { name: "Trocar e-mail" }).click();
  await expect(page.getByLabel("E-mail")).toHaveValue(EMAIL_TESTE);
});

test("depois de um erro, o e-mail digitado continua no campo", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("sem-arroba");
  await page.getByRole("button", { name: "Receber código de acesso" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Digite um e-mail válido.");
  await expect(page.getByLabel("E-mail")).toHaveValue("sem-arroba");
});
