import { expect, test } from "@playwright/test";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";

const cursor = (l: import("@playwright/test").Locator) => l.evaluate((e) => getComputedStyle(e).cursor);
const fundo = (l: import("@playwright/test").Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor);

test("tags e botões mostram que dá para clicar: mãozinha e mudança ao passar o mouse (Gastos e Ajustes)", async ({ page, isMobile }) => {
  test.skip(isMobile, "mouse só no computador");
  await entrar(page, EMAIL_TESTE);

  await page.goto("/gastos");
  const cartao = page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Cartão" });
  expect(await cursor(cartao)).toBe("pointer");
  const antes = await fundo(cartao);
  await cartao.hover();
  await expect.poll(() => fundo(cartao)).not.toBe(antes);
  expect(await cursor(page.getByRole("button", { name: "Todos" }).first())).toBe("pointer");
  expect(await cursor(page.getByRole("button", { name: /^Próximo mês/ }))).toBe("pointer");

  await page.goto("/ajustes");
  const tipo = page.getByRole("button", { name: /Transporte: variável/ });
  expect(await cursor(tipo)).toBe("pointer");
  const etiqueta = tipo.locator("span");
  const antesTipo = await fundo(etiqueta);
  await tipo.hover();
  await expect.poll(() => fundo(etiqueta)).not.toBe(antesTipo);
  expect(await cursor(page.getByRole("button", { name: "Mais um mês" }))).toBe("pointer");
  expect(await cursor(page.getByRole("radio").first())).toBe("pointer");
});
