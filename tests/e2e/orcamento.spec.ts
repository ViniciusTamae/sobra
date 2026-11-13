import { expect, test } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

async function restaurar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin`update categorias set orcamento_cifrado = null`;
  await admin.end();
}
test.beforeEach(restaurar);
test.afterAll(restaurar);

test("Ajustes: 'Sugerir orçamentos' calcula pelo que foi importado, a IA explica e só aplica o que você marcar", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures/nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Sugerir orçamentos" }).filter({ visible: true }).click();
  const janela = page.getByRole("dialog", { name: "Sugerir orçamentos" });
  await expect(janela.getByText(/Calculado com o que você importou \(outubro\)/i)).toBeVisible();

  // Educação é fixa: maior mês 1.234,56 → R$ 1.240 (arredondado para cima)
  const educacao = janela.getByRole("checkbox", { name: "Aplicar Educação: R$ 1.240" });
  await expect(educacao).toBeChecked();
  await expect(janela.getByText("Motivo de teste da IA para Educação, sem números.")).toBeVisible();
  await expect(janela.getByText("Motivos escritos pela IA · os valores são calculados pelo app")).toBeVisible();

  // Desmarca tudo menos Educação e aplica
  for (const c of await janela.getByRole("checkbox").all()) if ((await c.getAttribute("aria-label"))?.startsWith("Aplicar Educação") === false) await c.uncheck();
  await janela.getByRole("button", { name: "Aplicar 1 orçamento" }).click();
  await expect(janela).toBeHidden();
  await expect(page.getByRole("button", { name: "Orçamento de Educação" }).filter({ visible: true })).toContainText("1.240");
  await expect(page.getByRole("button", { name: "Orçamento de Delivery" }).filter({ visible: true })).toContainText("—");
});

test("sem nada importado: avisa que precisa importar; rota exige sessão", async ({ page, request }) => {
  expect((await request.post("/api/orcamentos/sugestao")).status()).toBe(401);
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Sugerir orçamentos" }).filter({ visible: true }).click();
  await expect(page.getByRole("dialog", { name: "Sugerir orçamentos" })).toContainText("Ainda não há gastos importados");
});
