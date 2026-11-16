import { expect, test } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";
import { PORTA_IA } from "../../playwright.config";

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin.end();
});

test("IA: palpites ao importar, confirmar com um clique, Pix de pessoa nunca vai para a IA, dica do mês", async ({ page, isMobile }) => {
  test.skip(isMobile, "fluxo do painel 'Para revisar' (computador); celular usa os mesmos componentes");
  await entrar(page, EMAIL_TESTE);

  // Importa cartão + conta (com Pix para pessoas)
  for (const f of ["nubank-exemplo.csv", "nubank-conta-longo.csv"]) {
    await page.goto("/importar");
    await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", f));
    await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
    await expect(page.getByRole("status")).toBeVisible();
  }
  await expect(page.getByRole("status")).toContainText(/Pix para pessoas não vão para a IA/);

  // O que foi para a IA: lojas sim; nomes de pessoas, CPF e banco nunca
  const pedidos = (await (await fetch(`http://localhost:${PORTA_IA}/__pedidos`)).json()) as { usuario: string; auth: string }[];
  const enviado = pedidos.map((p) => p.usuario).join("\n");
  expect(enviado).toContain("LOJA DO ZE");
  expect(enviado).not.toMatch(/Fulano|Ciclano|Beltran|\d{3}\.\d{3}|BANCO EXEMPLO|Agência/i);
  expect(pedidos[0].auth).toBe("Bearer token-de-teste");

  // Gastos: Pag*Loja do Ze com palpite "Lazer?" (55%) para revisar; Passagens categorizada (90%)
  await page.goto("/gastos?mes=2026-10");
  const lista = page.locator("table");
  await expect(lista.getByText("Lazer? · palpite da IA")).toHaveCount(1);
  const revisar = page.getByRole("complementary").getByRole("region", { name: "Para revisar" });
  await expect(revisar).toContainText("IA 55%");
  // Confirmar com um clique
  await revisar.getByRole("button", { name: /^Confirmar Lazer para Pag\*Loja do Ze/ }).click();
  await expect(revisar.getByRole("status")).toContainText("Confirmado: Lazer");
  await expect(lista.getByText("Lazer? · palpite da IA")).toHaveCount(0);
  const regras = (await (await page.request.get("/api/regras")).json()) as { padrao: string }[];
  expect(regras[0].padrao).toBe("LOJA DO ZE");

  // Dica do mês escrita pela IA
  await page.goto("/?mes=2026-10");
  const dica = page.getByRole("region", { name: "DICA" });
  await expect(dica).toContainText("Dica de teste da IA");
  await expect(dica).toContainText("Escrita pela IA");
});

test("APIs da IA exigem sessão e validam", async ({ page, request }) => {
  expect((await request.post("/api/analise?mes=2026-10", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/categorizar", { data: { mes: "2026-10" } })).status()).toBe(401);
  await entrar(page, EMAIL_TESTE);
  expect((await page.request.post("/api/analise?mes=outubro", { data: {} })).status()).toBe(400);
  expect((await page.request.post("/api/categorizar", { data: { mes: "x" } })).status()).toBe(400);
});

test("'Pedir palpites à IA' conta só o que pode ir para a IA", async ({ page, isMobile }) => {
  test.skip(isMobile, "painel do computador");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", "nubank-conta-longo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.goto("/gastos?mes=2026-10");
  const revisar = page.getByRole("complementary").getByRole("region", { name: "Para revisar" });
  // 5 pendentes; só os 2 débitos (mercearia, padaria) podem ir — os 3 Pix para pessoas não
  await expect(revisar.getByRole("button", { name: "Pedir palpites à IA (2)" })).toBeVisible();
  await expect(revisar.getByRole("button", { name: "outra…" })).toHaveCount(0);
});

test("'Perguntar à IA' em qualquer gasto de loja: sugere sem mudar nada; Pix para pessoa não tem o botão", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  for (const f of ["nubank-exemplo.csv", "nubank-conta-longo.csv"]) {
    await page.goto("/importar");
    await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", f));
    await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
    await expect(page.getByRole("status")).toBeVisible();
  }
  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");

  // Netflix já está em Assinaturas (regra). Perguntar à IA mostra a sugestão sem gravar.
  await lista.getByText("Netflix.com").filter({ visible: true }).first().click();
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });
  await detalhes.getByRole("button", { name: "Perguntar à IA" }).click();
  await expect(detalhes.getByRole("status")).toContainText("A IA sugere Assinaturas (95% de certeza)");
  await expect(detalhes.getByRole("button", { name: /Assinaturas.*IA/ })).toHaveAttribute("aria-pressed", "true");
  await detalhes.getByRole("button", { name: "Fechar" }).click();
  const netflix = (await (await page.request.get("/api/transacoes?mes=2026-10&busca=netflix")).json()).transacoes[0];
  expect(netflix.origem).toBe("regra"); // nada foi gravado

  // Pix para pessoa: sem o botão (nunca vai para a IA)
  await lista.getByText(/Pix para Fulano Exemplo/i).filter({ visible: true }).first().click();
  await expect(detalhes.getByRole("button", { name: "Perguntar à IA" })).toHaveCount(0);
  // E a rota também recusa, mesmo chamada direto
  const pix = (await (await page.request.get("/api/transacoes?mes=2026-10&busca=fulano")).json()).transacoes[0];
  const r = await (await page.request.post(`/api/transacoes/${pix.id}/sugestao`)).json();
  expect(r).toMatchObject({ ok: false, motivo: "privacidade" });
});

test("Ajustes mostra quanto a IA acerta (palpites que você manteve), pelo menu", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  const painel = page.getByRole("region", { name: "IA DE CATEGORIZAÇÃO" });
  await expect(painel.getByTestId("acerto-ia")).toHaveText("Ainda sem palpites decididos. Confirme ou troque os palpites em Gastos para medir.");

  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures/nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Ajustes" }).click();
  await expect(painel.getByTestId("acerto-ia")).toHaveText(/^Palpites da IA que você manteve: \d+% \(\d+ de \d+\)\.$/);
});
