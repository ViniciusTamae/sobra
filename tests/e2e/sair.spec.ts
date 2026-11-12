import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "../../playwright.config";
import { entrar } from "./helpers";

test("Sair em Ajustes encerra a sessão", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await expect(page.getByRole("main")).toContainText(`Entrou como ${EMAIL_TESTE}`);

  await page.getByRole("main").getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);

  // Sessão acabou mesmo: páginas e API voltam a recusar.
  await page.goto("/gastos");
  await expect(page).toHaveURL(/\/entrar/);
  expect((await page.request.get("/api/transacoes")).status()).toBe(401);
});

test("Sair no menu lateral (computador)", async ({ page, isMobile }) => {
  test.skip(isMobile, "no celular o Sair fica em Ajustes");
  await entrar(page, EMAIL_TESTE);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar/);
});
