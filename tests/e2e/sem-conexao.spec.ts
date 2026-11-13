import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";

test("internet cai com o app aberto: tela 'Sem conexão' cobre tudo e some quando volta", async ({ page, context }) => {
  test.skip(!process.env.CI, "no 'next dev' o próprio Next recarrega a página quando a conexão cai; roda no build de produção (CI)");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/gastos");
  const tela = page.getByRole("alertdialog", { name: "Sem conexão" });
  await expect(tela).toHaveCount(0);

  await context.setOffline(true);
  await expect(tela).toBeVisible();
  await expect(tela).toContainText("Seus dados continuam guardados com segurança");
  expect((await new AxeBuilder({ page }).include("[role=alertdialog]").analyze()).violations).toEqual([]);

  // Tentar de novo ainda sem internet: avisa e continua na tela
  await tela.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(tela.getByRole("status")).toContainText("Ainda sem internet");

  await context.setOffline(false);
  await expect(tela).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Gastos", level: 1 })).toBeVisible();
});

test("abrir uma página sem internet mostra a tela do Sobra (service worker), sem guardar dados", async ({ page, context }) => {
  test.skip(!process.env.CI, "o service worker só é registrado no build de produção (CI)");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // a página passa a ser controlada pelo service worker
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  // O cache só tem a página offline: nenhuma página com dados, nenhuma API
  const noCache = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(noCache).toEqual(["/offline.html"]);

  await context.setOffline(true);
  await page.goto("/gastos").catch(() => {});
  await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
  await expect(page.getByText("sobra", { exact: true })).toBeVisible();

  // Sem internet, "Tentar de novo" avisa e fica
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("status")).toContainText("Ainda sem internet");

  // A internet volta: a página abre sozinha
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Gastos", level: 1 })).toBeVisible({ timeout: 15_000 });
});

test("sw.js e offline.html abrem sem login e não têm dado nenhum", async ({ request }) => {
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(await sw.text()).toContain('mode !== "navigate"');
  const off = await request.get("/offline.html");
  expect(off.status()).toBe(200);
  expect(await off.text()).toContain("Sem conexão");
});
