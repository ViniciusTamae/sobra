import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";

test("barra lateral: Ajustes e Sair no pé; bolinha solta o menu (abre na borda) e fixa de novo", async ({ page, isMobile }) => {
  test.skip(isMobile, "barra lateral só no computador");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/gastos");
  const nav = page.getByRole("navigation", { name: "Principal" }).filter({ has: page.getByRole("link", { name: "Importar" }) }).first();
  const titulo = page.getByRole("heading", { name: "Gastos", level: 1 });

  // Ajustes e Sair juntos, no pé (bem abaixo de Importar)
  const yImportar = (await nav.getByRole("link", { name: "Importar" }).boundingBox())!.y;
  const yAjustes = (await nav.getByRole("link", { name: "Ajustes" }).boundingBox())!.y;
  const ySair = (await nav.getByRole("button", { name: "Sair" }).boundingBox())!.y;
  expect(yAjustes - yImportar).toBeGreaterThan(page.viewportSize()!.height / 2);
  expect(ySair).toBeGreaterThan(yAjustes);

  // Fixo (●): o conteúdo começa depois da barra
  const bolinha = nav.getByRole("button", { name: "Fixar menu aberto" });
  await expect(bolinha).toHaveAttribute("aria-pressed", "true");
  const xFixo = (await titulo.boundingBox())!.x;
  expect(xFixo).toBeGreaterThan(200);

  // Solta (○): a barra some e o conteúdo usa a tela toda
  await bolinha.click();
  await expect(bolinha).toHaveAttribute("aria-pressed", "false");
  await page.mouse.move(800, 400);
  await expect.poll(async () => (await nav.boundingBox())!.x).toBeLessThan(-150);
  await expect.poll(async () => (await titulo.boundingBox())!.x).toBeLessThan(xFixo);

  // Mouse na borda esquerda: abre por cima; tirando, fecha
  await page.mouse.move(5, 400);
  await expect.poll(async () => (await nav.boundingBox())!.x).toBe(0);
  await nav.getByRole("link", { name: "Mês" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.mouse.move(900, 400);
  await expect.poll(async () => (await nav.boundingBox())!.x).toBeLessThan(-150);

  // Lembra depois de recarregar
  await page.reload();
  await expect(bolinha).toHaveAttribute("aria-pressed", "false");

  // Fixa de novo
  await page.mouse.move(5, 400);
  await bolinha.click();
  await page.mouse.move(900, 400);
  await expect(bolinha).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  expect((await nav.boundingBox())!.x).toBe(0);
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
