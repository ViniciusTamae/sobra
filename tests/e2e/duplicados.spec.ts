import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// Conferir duplicados: aviso no Importar e em Gastos, tela alcançável pelo menu (celular e computador).

async function limpar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
  await admin.end();
}
test.beforeEach(limpar);
test.afterAll(limpar);

test("banco vazio: sem aviso em Gastos e a tela diz que está tudo certo", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" }).click();
  await expect(page.getByRole("link", { name: /possíve(l|is) duplicado/ })).toHaveCount(0);
  await page.goto("/gastos/duplicados");
  await expect(page.getByTestId("dup-resumo")).toHaveText("Nenhum possível duplicado. Tudo certo por aqui.");
});

test("importar avisa; em Gastos → Conferir: 'são diferentes' e 'é duplicado'", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  const csv = ["date,title,amount", '2026-10-30,Uber *Trip,"19,80"', '2026-10-30,Uber *Trip,"19,80"', '2026-10-28,Padaria Exemplo,"8,00"', '2026-10-28,Padaria Exemplo,"8,00"', '2026-10-27,Mercado Exemplo,"50,00"'].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "Nubank_2026-11-06.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toContainText("⚠ 2 possíveis duplicados para conferir.");

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" }).click();
  await page.getByRole("link", { name: "⚠ 2 possíveis duplicados para conferir" }).click();
  await expect(page).toHaveURL(/\/gastos\/duplicados$/);

  const uber = page.getByRole("region", { name: /Possível duplicado: Uber/i });
  await expect(uber.getByText(/^veio de arquivo · /).first()).toBeVisible();
  await uber.getByRole("button", { name: "São gastos diferentes" }).click();
  await expect(page.getByRole("status")).toContainText("Não pergunto de novo.");

  const padaria = page.getByRole("region", { name: /Possível duplicado: Padaria/i });
  await padaria.getByRole("button", { name: "É duplicado: apagar a cópia" }).click();
  await expect(page.getByRole("status")).toContainText("1 cópia apagada, ficou um.");
  await expect(page.getByTestId("dup-resumo")).toHaveText("Nenhum possível duplicado. Tudo certo por aqui.");

  // Gastos: aviso sumiu; Padaria ficou uma vez só, Uber duas
  await page.goto("/gastos?mes=2026-11");
  await expect(page.getByRole("link", { name: /possíve(l|is) duplicado/ })).toHaveCount(0);
  const n = async (busca: string) => ((await (await page.request.get(`/api/transacoes?mes=2026-11&busca=${busca}`)).json()).transacoes as unknown[]).length;
  expect(await n("padaria")).toBe(1);
  expect(await n("uber")).toBe(2);
});
