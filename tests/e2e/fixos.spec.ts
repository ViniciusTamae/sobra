import { expect, test } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin`update categorias set tipo = 'variavel' where nome = 'Saúde'`;
  await admin.end();
});

test("'Gasto fixo' nos detalhes: liga, aparece o selo, entra no custo fixo; categoria fixa já vem ligada; tira em Ajustes", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures/nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  const fixoAntes = (await (await page.request.get("/api/resumo?mes=2026-10")).json()).fixoVsVariavel.fixoCentavos;

  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });

  // Netflix: Assinaturas é categoria fixa → já vem ligado e travado
  await lista.getByText("Netflix.com").filter({ visible: true }).first().click();
  await expect(detalhes.getByRole("switch", { name: "Gasto fixo" })).toBeChecked();
  await expect(detalhes.getByRole("switch", { name: "Gasto fixo" })).toBeDisabled();
  await expect(detalhes.getByText(/a categoria Assinaturas é fixa/)).toBeVisible();
  await detalhes.getByRole("button", { name: "Fechar" }).click();

  // Drogasil (Saúde, variável): liga
  await lista.getByText("Drogasil").filter({ visible: true }).first().click();
  const chave = detalhes.getByRole("switch", { name: "Gasto fixo" });
  await expect(chave).not.toBeChecked();
  await chave.check({ force: true });
  await expect(chave).toBeChecked();
  await expect(page.getByText(/DROGASIL agora é gasto fixo/i).first()).toBeVisible();
  await detalhes.getByRole("button", { name: "Fechar" }).click();

  // Selo FIXO na lista e o custo fixo subiu R$ 57,32
  const linha = isMobile ? lista.locator("li", { hasText: "Drogasil" }) : lista.locator("tr", { hasText: "Drogasil" });
  await expect(linha.getByText("FIXO", { exact: true }).filter({ visible: true })).toBeVisible();
  const fixoDepois = (await (await page.request.get("/api/resumo?mes=2026-10")).json()).fixoVsVariavel.fixoCentavos;
  expect(fixoDepois - fixoAntes).toBe(5732);

  // Em Ajustes: aparece e dá para tirar
  await page.goto("/ajustes");
  const bloco = page.getByRole("region", { name: /GASTOS FIXOS/ });
  await expect(bloco.getByText("contém “DROGASIL”")).toBeVisible();
  await bloco.getByRole("button", { name: "Deixar de ser fixo: DROGASIL" }).click();
  await expect(bloco.getByText(/GASTOS FIXOS · 0/)).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/resumo?mes=2026-10")).json()).fixoVsVariavel.fixoCentavos).toBe(fixoAntes);
});

test("as rotas de gasto fixo exigem sessão", async ({ request }) => {
  expect((await request.put("/api/transacoes/1/fixo")).status()).toBe(401);
  expect((await request.delete("/api/transacoes/1/fixo")).status()).toBe(401);
  expect((await request.delete("/api/fixos/1")).status()).toBe(401);
});
