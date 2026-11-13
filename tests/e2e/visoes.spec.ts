import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin.end();
});

async function importar(page: Page, arquivo: string) {
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", arquivo));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
}

test("Gastos, Entradas e Extrato da conta separam o que entrou, o que saiu e os movimentos da reserva", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv"); // cartão de outubro
  await importar(page, "nubank-conta-longo.csv"); // conta de outubro: salário, resgate, aplicação, fatura, Pix
  const main = page.getByRole("main");
  const lista = isMobile ? main.locator("section[aria-label]") : main.locator("table");

  // GASTOS: nada de salário, Pix recebido, resgate, aplicação ou fatura
  await page.goto("/gastos?mes=2026-10");
  await expect(page.getByRole("navigation", { name: "Visão" }).getByRole("link", { name: "Gastos" })).toHaveAttribute("aria-current", "page");
  await expect(lista.getByText(/Pix de EMPRESA EXEMPLO/i)).toHaveCount(0);
  await expect(lista.getByText(/Resgate RDB|Aplicação RDB|Pagamento de fatura/i)).toHaveCount(0);
  await expect(lista.getByText(/Pix para Fulano Exemplo/i).first()).toBeVisible();
  await expect(lista.getByText("iFood - NuPay").first()).toBeVisible();
  if (!isMobile) await expect(page.getByRole("complementary").getByText(/TRANSFER|Pix de EMPRESA/i)).toHaveCount(0); // salário não está em "Para revisar"

  // Só cartão / só conta
  await page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Cartão" }).click();
  await expect(page).toHaveURL(/conta=cartao/);
  await expect(lista.getByText("iFood - NuPay").first()).toBeVisible();
  await expect(lista.getByText(/Pix para Fulano/i)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Conta" }).click();
  await expect(page).toHaveURL(/conta=conta/);
  await expect(lista.getByText(/Pix para Fulano/i).first()).toBeVisible();
  await expect(lista.getByText("iFood - NuPay")).toHaveCount(0);

  // ENTRADAS: salário e Pix recebido (5.200 + 250); resgate da reserva não é entrada
  await page.getByRole("navigation", { name: "Visão" }).getByRole("link", { name: "Entradas" }).click();
  await expect(page).toHaveURL(/ver=entradas/);
  await expect(lista.getByText(/Pix de EMPRESA EXEMPLO/i).first()).toBeVisible();
  await expect(lista.getByText(/Pix de Beltrano Exemplo/i).first()).toBeVisible();
  await expect(lista.getByText(/Resgate RDB/i)).toHaveCount(0);
  await expect(main.getByText(isMobile ? "R$ 5.450 entraram" : "Entrou na conta · 2 entradas")).toBeVisible();

  // EXTRATO DA CONTA: tudo da conta, com os totais de cada tipo (sem o cartão)
  await page.getByRole("navigation", { name: "Visão" }).getByRole("link", { name: "Extrato da conta" }).click();
  await expect(page).toHaveURL(/ver=extrato/);
  await expect(lista.getByText(/Resgate RDB/i).first()).toBeVisible();
  await expect(lista.getByText(/Aplicação RDB/i).first()).toBeVisible();
  await expect(lista.getByText(/Pagamento de fatura/i).first()).toBeVisible();
  await expect(lista.getByText("iFood - NuPay")).toHaveCount(0);
  if (!isMobile) {
    const resumo = page.getByRole("region", { name: "Conta Nubank no mês" });
    // saldo = 5.450 + 3.000 − (140 + 7,80 + 22,40 + 720 + 310) − 3.120,45 − 2.950 = 1.179,35
    await expect(resumo).toContainText("+R$ 1.179");
    await expect(resumo).toContainText("+ R$ 5.450,00");
    await expect(resumo).toContainText("+ R$ 3.000,00");
    await expect(resumo).toContainText("− R$ 1.200,20");
    await expect(resumo).toContainText("− R$ 3.120,45");
    await expect(resumo).toContainText("− R$ 2.950,00");
  }
});

test("a reserva se atualiza sozinha com aplicações e resgates depois do ponto de partida", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  // Ponto de partida: R$ 10.000 hoje
  expect((await page.request.patch("/api/configuracoes", { data: { reservaAtualCentavos: 1000000 } })).status()).toBe(200);
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 86_400_000);
  const d = (x: Date) => `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}/${x.getFullYear()}`;
  const csv = ["Data,Valor,Identificador,Descrição", `${d(amanha)},3000.00,r-1,Resgate RDB`, `${d(amanha)},-2990.00,r-2,Aplicação RDB`].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "conta.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  const cfg = await (await page.request.get("/api/configuracoes")).json();
  expect(cfg).toMatchObject({ reservaAtualCentavos: 999000, reservaBaseCentavos: 1000000, movimentoReservaCentavos: -1000 });
  await page.goto("/ajustes");
  await expect(page.getByRole("region", { name: "Meta da reserva de emergência" })).toContainText("R$ 9.990");
  await expect(page.getByRole("region", { name: "Meta da reserva de emergência" })).toContainText("− R$ 10,00");
});
