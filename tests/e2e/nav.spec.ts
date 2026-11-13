import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";

test("barra lateral: Ajustes e Sair no pé; botão « recolhe para ícones, lembra a escolha e continua navegando", async ({ page, isMobile }) => {
  test.skip(isMobile, "barra lateral só no computador");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/gastos");
  const nav = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true });

  // Ajustes e Sair juntos, no pé (bem abaixo de Importar)
  const yImportar = (await nav.getByRole("link", { name: "Importar" }).boundingBox())!.y;
  const yAjustes = (await nav.getByRole("link", { name: "Ajustes" }).boundingBox())!.y;
  const ySair = (await nav.getByRole("button", { name: "Sair" }).boundingBox())!.y;
  expect(yAjustes - yImportar).toBeGreaterThan(page.viewportSize()!.height / 2);
  expect(ySair).toBeGreaterThan(yAjustes);

  // Recolher: fica fina e o nome some (mas continua acessível)
  await nav.getByRole("button", { name: "Recolher menu" }).click();
  await expect(nav.getByRole("button", { name: "Abrir menu" })).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThan(90);

  // Lembra depois de recarregar e navega pelos ícones
  await page.reload();
  await expect(nav.getByRole("button", { name: "Abrir menu" })).toBeVisible();
  expect((await nav.boundingBox())!.width).toBeLessThan(90);
  await nav.getByRole("link", { name: "Mês" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(nav.getByRole("link", { name: "Mês" })).toHaveAttribute("aria-current", "page");

  // Abre de novo
  await nav.getByRole("button", { name: "Abrir menu" }).click();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeGreaterThan(180);
  await page.reload();
  await expect(nav.getByRole("button", { name: "Recolher menu" })).toBeVisible();
});

test("linha embaixo da aba ativa é animada (e some o movimento com 'reduzir movimento')", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/gastos");
  const nav = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true });
  const linha = nav.getByRole("link", { name: "Gastos" }).locator("span[aria-hidden=true].bg-texto");
  const estilo = () => linha.evaluate((e) => ({ dur: getComputedStyle(e).transitionDuration, s: getComputedStyle(e).scale }));

  await expect.poll(async () => (await estilo()).s).toMatch(/^(1|1 1|none)$/); // cheia
  expect(parseFloat((await estilo()).dur)).toBeGreaterThanOrEqual(0.2);
  const outra = nav.getByRole("link", { name: "Importar" }).locator("span[aria-hidden=true].bg-texto");
  expect(await outra.evaluate((e) => getComputedStyle(e).scale)).toMatch(/^0 1$/); // recolhida

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(parseFloat((await estilo()).dur)).toBeLessThan(0.01);
});
