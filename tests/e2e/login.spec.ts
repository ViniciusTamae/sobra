import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "../../playwright.config";
import { entrar } from "./helpers";

test("e-mail fora da lista é recusado sem enviar link", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("intruso@exemplo.com");
  await page.getByRole("button", { name: "Receber link de acesso" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Este e-mail não tem acesso ao Sobra.");
});

test("link mágico: entra, navega pelas 4 abas e não volta para /entrar", async ({ page, isMobile }) => {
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
