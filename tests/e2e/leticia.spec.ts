import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// LeticiaIA (botão no canto, em todas as telas), com a IA falsa (tests/e2e/ia-falsa.mjs), no celular e no computador.

async function limpar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises, duplicados_ignorados, transacoes_apagadas, reserva_movimentos, reserva_posicoes restart identity cascade`;
  await admin`delete from configuracoes where chave in ('meta_reserva_centavos', 'reserva_usa_posicoes')`;
  await admin.end();
}
test.beforeEach(limpar);
test.afterAll(limpar);

const botao = (page: Page) => page.getByRole("button", { name: "LeticiaIA", exact: true });
const painel = (page: Page) => page.getByRole("dialog", { name: "LeticiaIA" });

test("banco vazio: o botão aparece em todas as telas do menu; perguntas prontas, pergunta escrita e 'Abrir …'", async ({ page }) => {
  await entrar(page, EMAIL_TESTE, { avisoLeticia: true });
  const menu = page.getByRole("navigation", { name: "Principal" });
  for (const tela of ["Gastos", "Reserva", "Importar", "Ajustes", "Mês"]) {
    await menu.getByRole("link", { name: tela }).click();
    await expect(botao(page)).toBeVisible();
  }
  // Mês tranquilo e sem duplicados: nenhum aviso no canto
  await expect(page.getByRole("complementary", { name: "Aviso da LeticiaIA" })).toHaveCount(0);

  await botao(page).click();
  await expect(painel(page)).toBeVisible();
  const prontas = painel(page).getByRole("group", { name: "Perguntas prontas" });
  await expect(prontas.getByRole("button")).toHaveText([
    "Como guardar mais dinheiro?",
    "Onde gastei mais este mês?",
    "Quanto ainda posso gastar até o fim do mês?",
    "Tem alguma cobrança estranha?",
    "Como funciona o app?",
  ]);
  await prontas.getByRole("button", { name: "Como funciona o app?" }).click();
  const respostas = painel(page).getByTestId("resposta-leticia");
  await expect(respostas.first()).toHaveText("Resposta de teste da LeticiaIA para: Como funciona o app?");

  // Pergunta sobre o app: a resposta traz o botão para a tela
  await painel(page).getByLabel("Sua pergunta para a LeticiaIA").fill("como importo a fatura?");
  await painel(page).getByRole("button", { name: "Perguntar" }).click();
  await expect(respostas).toHaveCount(2);
  await painel(page).getByRole("link", { name: "Abrir Importar" }).click();
  await expect(page).toHaveURL(/\/importar$/);
  await expect(painel(page)).toBeHidden();

  // A conversa continua lá ao abrir de novo
  await botao(page).click();
  await expect(respostas).toHaveCount(2);
  // Tela que não é do app: sem botão
  await painel(page).getByLabel("Sua pergunta para a LeticiaIA").fill("tela falsa");
  await painel(page).getByRole("button", { name: "Perguntar" }).click();
  await expect(respostas).toHaveCount(3);
  await expect(painel(page).getByRole("link", { name: /^Abrir/ })).toHaveCount(1);
});

test("número inventado pela IA: quem responde é o app, e a tela avisa", async ({ page }) => {
  await entrar(page, EMAIL_TESTE, { avisoLeticia: true });
  await botao(page).click();
  await painel(page).getByLabel("Sua pergunta para a LeticiaIA").fill("invente um número");
  await painel(page).getByRole("button", { name: "Perguntar" }).click();
  const resposta = painel(page).getByTestId("resposta-leticia");
  await expect(resposta).toContainText("Ainda não sei responder isso");
  await expect(resposta).not.toContainText("987");
  await expect(painel(page).getByText("Resposta do app (a da IA não passou na conferência dos números).")).toBeVisible();
});

test("Reserva → 'Perguntar à LeticiaIA' abre a conversa já em 'Como guardar mais dinheiro?'", async ({ page }) => {
  await entrar(page, EMAIL_TESTE, { avisoLeticia: true });
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Reserva" }).click();
  await page.getByRole("region", { name: "Como guardar mais" }).getByRole("button", { name: "Perguntar à LeticiaIA" }).click();
  await expect(painel(page).getByText("Como guardar mais dinheiro?", { exact: true }).last()).toBeVisible();
  // Sem meta: o app pede a meta e leva até a Reserva
  await expect(painel(page).getByTestId("resposta-leticia")).toContainText("Defina a meta da reserva");
});

test("aviso no canto: duplicados para conferir; fechado, não volta no mesmo dia", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE, { avisoLeticia: true });
  const csv = ["date,title,amount", '2026-10-30,Uber *Trip,"19,80"', '2026-10-30,Uber *Trip,"19,80"'].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "Nubank_2026-11-06.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status").first()).toBeVisible();

  await page.goto("/gastos");
  const aviso = page.getByRole("complementary", { name: "Aviso da LeticiaIA" });
  await expect(aviso).toContainText("Tem 1 possível duplicado para conferir em Gastos.");
  if (isMobile) {
    // No celular, o botão sobe acima do "+ Gasto" (não ficam um em cima do outro)
    const a = (await botao(page).boundingBox())!;
    const b = (await page.getByRole("button", { name: "+ Gasto" }).filter({ visible: true }).boundingBox())!;
    expect(a.y + a.height).toBeLessThanOrEqual(b.y);
  }
  await aviso.getByRole("link", { name: "Abrir Conferir duplicados" }).click();
  await expect(page).toHaveURL(/\/gastos\/duplicados$/);
  await page.reload();
  await expect(botao(page)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Aviso da LeticiaIA" })).toHaveCount(0);
});
