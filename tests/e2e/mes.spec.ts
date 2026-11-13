import { expect, test } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

const fixture = (nome: string) => path.resolve("tests/fixtures", nome);

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, reserva_posicoes, reserva_movimentos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin.end();
});

async function importarArquivo(page: import("@playwright/test").Page, nome: string) {
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture(nome));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
}

test("mês sem dados convida a importar", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/?mes=2026-10");
  await expect(page.getByRole("heading", { name: "Nada em outubro ainda" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Importar extrato" }).last()).toBeVisible();
});

test("aba Mês mostra os mesmos números do /api/resumo e o bloco da reserva abre a tela Reserva", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importarArquivo(page, "nubank-exemplo.csv");
  await importarArquivo(page, "nubank-conta-exemplo.csv");

  const api = await (await page.request.get("/api/resumo?mes=2026-10")).json();
  expect(api.totais).toEqual({ entrouCentavos: 450000, saiuCentavos: 449523, sobrouCentavos: 477 });

  await page.goto("/?mes=2026-10");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Sobrou este mês" })).toBeVisible();
  await expect(main.getByText("R$ 5", { exact: true })).toBeVisible(); // 4,77 arredondado
  await expect(main.getByText("de R$ 4.500 que entraram")).toBeVisible();
  if (!isMobile) {
    await expect(main.getByText("saíram R$ 4.495")).toBeVisible();
    await expect(main.getByRole("heading", { name: "Maiores gastos" })).toBeVisible();
  }

  // Legenda: 5 maiores + Outros, com os valores da API
  const legenda = main.locator("ul").first();
  await expect(legenda.locator("li")).toHaveCount(api.legenda.length);
  for (const f of api.legenda) {
    await expect(legenda).toContainText(f.nome);
    await expect(legenda).toContainText(new Intl.NumberFormat("pt-BR").format(Math.round(f.centavos / 100)));
  }

  // Reserva: meta 6 × 2.751,36 = 16.508; guardar 8.254,08 = 50%
  const reserva = main.getByRole("link", { name: "Ver reserva de emergência" });
  await expect(reserva).toContainText("0%");
  await expect(reserva).toContainText("R$ 0 de R$ 16.508");
  await reserva.click();
  await expect(page).toHaveURL(/\/reserva$/);
  await expect(page.getByRole("heading", { name: "Reserva de emergência" })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar onde está o dinheiro" }).click();
  const dialogo = page.getByRole("dialog", { name: "Onde está o dinheiro" });
  await dialogo.getByLabel("Nome").fill("Caixinha Exemplo");
  await dialogo.getByLabel("Saldo hoje (R$)").fill("8.254,08");
  await dialogo.getByRole("button", { name: "Adicionar" }).click();
  await expect(dialogo).toBeHidden();
  await page.goto("/?mes=2026-10");
  await expect(reserva).toContainText("50%");
  await expect(reserva).toContainText("R$ 8.254 de R$ 16.508");
  expect((await (await page.request.get("/api/configuracoes")).json()).reservaAtualCentavos).toBe(825408);
});

test("só com a fatura: 'Faltou este mês' e convite para o extrato da conta", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importarArquivo(page, "nubank-exemplo.csv");
  await page.goto("/?mes=2026-10");
  await expect(page.getByRole("heading", { name: "Faltou este mês" })).toBeVisible();
  await expect(page.getByRole("link", { name: "importe o extrato da conta" })).toBeVisible();
});

test("APIs do resumo e configurações exigem sessão e validam", async ({ page, request }) => {
  expect((await request.get("/api/resumo?mes=2026-10")).status()).toBe(401);
  expect((await request.patch("/api/configuracoes", { data: { reservaAtualCentavos: 1 } })).status()).toBe(401);
  await entrar(page, EMAIL_TESTE);
  expect((await page.request.get("/api/resumo?mes=outubro")).status()).toBe(400);
  expect((await page.request.patch("/api/configuracoes", { data: { reservaAtualCentavos: -5 } })).status()).toBe(400);
  expect((await page.request.patch("/api/configuracoes", { data: { mesesReserva: 99 } })).status()).toBe(400);
  expect((await page.request.patch("/api/configuracoes", { data: {} })).status()).toBe(400);
});

test("fatura com vencimento no nome conta no mês do vencimento", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/importar");
  const { readFileSync } = await import("node:fs");
  await page.getByLabel("Arquivo do extrato").setInputFiles({
    name: "Nubank_2026-11-06.csv",
    mimeType: "text/csv",
    buffer: readFileSync(fixture("nubank-exemplo.csv")),
  });
  await expect(page.getByText(/vence 06\/11/)).toBeVisible();
  await page.getByRole("button", { name: "Importar 15 gastos" }).click();
  await expect(page.getByRole("link", { name: "Ver gastos de novembro" })).toBeVisible();

  // Outubro (mês das compras) fica vazio; novembro (vencimento) tem a fatura, com as datas reais na lista
  await page.goto("/?mes=2026-10");
  await expect(page.getByRole("heading", { name: "Nada em outubro ainda" })).toBeVisible();
  await page.goto("/?mes=2026-11");
  await expect(page.getByRole("heading", { name: "Faltou este mês" })).toBeVisible();
  await expect(page.getByRole("main").getByText("R$ 2.285", { exact: true })).toBeVisible();
  await page.goto("/gastos?mes=2026-11");
  await expect(page.getByRole("main").getByText(/31\/10|SÁB, 31 OUT/).filter({ visible: true }).first()).toBeVisible();
});

test("barra por categoria cresce em cascata: o próximo pedaço só começa quando o anterior termina; sem animação com 'reduzir movimento'", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importarArquivo(page, "nubank-exemplo.csv");
  const tempos = async () => {
    await page.goto("/?mes=2026-10");
    const barra = page.getByRole("main").getByRole("img", { name: /^Para onde foi o dinheiro/ });
    await expect(barra).toBeVisible();
    return barra.locator(".cascata-x").evaluateAll((els) =>
      els.map((e) => ({ atraso: parseFloat(getComputedStyle(e).animationDelay), duracao: parseFloat(getComputedStyle(e).animationDuration) })),
    );
  };
  const t = await tempos();
  expect(t.length).toBeGreaterThan(2);
  expect(t[0].atraso).toBe(0);
  for (let i = 1; i < t.length; i++) expect(t[i].atraso).toBeCloseTo(t[i - 1].atraso + t[i - 1].duracao, 3);
  expect(t.at(-1)!.atraso + t.at(-1)!.duracao).toBeLessThanOrEqual(1.85); // a barra toda em ~1,8 s

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await tempos()).every((x) => x.atraso === 0)).toBe(true);
});

test("trocar de mês recria a tela: as barras crescem de novo desde o começo", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importarArquivo(page, "nubank-exemplo.csv");
  // Setembro com a mesma categoria principal de outubro: é aí que o React reaproveitava o pedaço da barra
  const principal = (await (await page.request.get("/api/resumo?mes=2026-10")).json()).legenda[0].categoriaId;
  expect((await page.request.post("/api/transacoes", { data: { data: "2026-09-10", descricao: "Compra Exemplo", valorCentavos: -999000, categoriaId: principal, contaId: 1 } })).status()).toBe(201);
  const barra = page.getByRole("main").getByRole("img", { name: /^Para onde foi o dinheiro/ });
  const marcar = () => barra.locator(".cascata-x").first().evaluate((el) => ((el as HTMLElement).dataset.marcaTeste = "1"));
  const marcado = () => barra.locator(".cascata-x").first().evaluate((el) => (el as HTMLElement).dataset.marcaTeste ?? null);

  await page.goto("/?mes=2026-10");
  await expect(barra).toBeVisible();
  await marcar();
  await page.getByRole("button", { name: "Mês anterior: Setembro 2026" }).first().click();
  await expect(page).toHaveURL(/mes=2026-09/);
  await expect(barra).toBeVisible();
  expect(await marcado()).toBeNull(); // elemento novo = animação do zero
  await marcar();
  await page.getByRole("button", { name: "Próximo mês: Outubro 2026" }).first().click();
  await expect(page).toHaveURL(/mes=2026-10/);
  await expect(barra).toBeVisible();
  expect(await marcado()).toBeNull();
});
