import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// "Como guardar mais" na Reserva (IA falsa: tests/e2e/ia-falsa.mjs), no celular e no computador.

async function limpar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises, reserva_movimentos, reserva_posicoes restart identity cascade`;
  await admin`delete from configuracoes where chave in ('meta_reserva_centavos', 'reserva_usa_posicoes')`;
  await admin.end();
}

test.beforeEach(limpar);
test.afterAll(limpar);

test("banco vazio, pelo menu: pedir dicas sem meta → o app pede para definir a meta", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Reserva" }).click();
  const bloco = page.getByRole("region", { name: "Como guardar mais" });
  await bloco.getByRole("button", { name: "Pedir dicas" }).click();
  await expect(bloco.getByTestId("resposta-reserva")).toContainText("Defina a meta da reserva");
});

test("com meta: conversa com a IA; número inventado é trocado pela resposta do app", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  expect((await page.request.patch("/api/configuracoes", { data: { metaReservaCentavos: 1500000 } })).ok()).toBe(true);
  await page.goto("/reserva");
  const bloco = page.getByRole("region", { name: "Como guardar mais" });
  await bloco.getByRole("button", { name: "Pedir dicas" }).click();
  const respostas = bloco.getByTestId("resposta-reserva");
  await expect(respostas.first()).toHaveText("Dica de teste da IA: comece pelos gastos variáveis que mais pesam e guarde a diferença todo mês.");

  // Sugestão pronta
  await bloco.getByRole("button", { name: "Onde eu corto primeiro?" }).click();
  await expect(respostas).toHaveCount(2);
  await expect(bloco.getByText("Onde eu corto primeiro?", { exact: true }).filter({ visible: true }).last()).toBeVisible();

  // Pergunta escrita que faz a IA falsa inventar um número
  await bloco.getByLabel("Sua pergunta sobre a reserva").fill("invente um número");
  await bloco.getByRole("button", { name: "Perguntar" }).click();
  await expect(respostas).toHaveCount(3);
  await expect(respostas.last()).not.toContainText("987");
  await expect(bloco.getByText("Resposta do app (a da IA não passou na conferência dos números).")).toBeVisible();
});
