import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, reserva_posicoes, reserva_movimentos restart identity cascade`;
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
  // Na tela Reserva o valor vira a aplicação "Reserva", que continua recebendo o extrato
  await page.goto("/reserva");
  await expect(page.getByRole("main").getByRole("region", { name: "Guardado" })).toContainText("R$ 9.990");
  const posicoes = await (await page.request.get("/api/reserva/posicoes")).json();
  expect(posicoes).toMatchObject([{ nome: "Reserva", recebeExtrato: true, saldoCentavos: 999000 }]);
});

test("gastos separados em dois blocos: cartão (com a fatura) e conta", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  // Fatura que vence em 06/11 com compras de outubro + extrato da conta de novembro (inventados)
  await page.goto("/importar");
  const { readFileSync } = await import("node:fs");
  await page.getByLabel("Arquivo do extrato").setInputFiles({
    name: "Nubank_2026-11-06.csv",
    mimeType: "text/csv",
    buffer: readFileSync(path.resolve("tests/fixtures/nubank-exemplo.csv")),
  });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const conta = ["Data,Valor,Identificador,Descrição", "03/11/2026,-25.00,c-1,Compra no débito - PADARIA EXEMPLO", "08/11/2026,-120.00,c-2,Transferência enviada pelo Pix - Fulano Exemplo - •••.000.000-•• - BANCO EXEMPLO"].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "conta.csv", mimeType: "text/csv", buffer: Buffer.from(conta) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/gastos?mes=2026-11");
  const cartao = page.getByRole("region", { name: "Cartão de crédito" });
  const daConta = page.getByRole("region", { name: "Conta · débito, Pix e dinheiro" });
  await expect(cartao).toContainText("Fatura que vence em 06/11 (fechou em 30/10)");
  await expect(cartao).toContainText("compras de 10/10 a 31/10");
  await expect(cartao).toContainText("R$ 2.285,23"); // compras − estorno
  await expect(daConta).toContainText("movimentos de 03/11 a 08/11");
  await expect(daConta).toContainText("R$ 145,00");
  await expect(cartao.getByText("iFood - NuPay").filter({ visible: true }).first()).toBeVisible();
  await expect(cartao.getByText(/Padaria Exemplo/i)).toHaveCount(0);
  await expect(daConta.getByText(/Padaria Exemplo/i).filter({ visible: true }).first()).toBeVisible();
  // Total = cartão + conta
  await expect(page.getByText(isMobile ? "R$ 2.430 saíram" : "R$ 2.430", { exact: !isMobile }).first()).toBeVisible();

  // Abrir e fechar: fechado mostra título e total, esconde a lista; fica lembrado ao recarregar
  const cabecalhoCartao = cartao.getByRole("button", { name: /Cartão de crédito/ });
  await expect(cabecalhoCartao).toHaveAttribute("aria-expanded", "true");
  await cabecalhoCartao.click();
  await expect(cabecalhoCartao).toHaveAttribute("aria-expanded", "false");
  await expect(cartao.getByText("iFood - NuPay").filter({ visible: true })).toHaveCount(0);
  await expect(cartao).toContainText("R$ 2.285,23");
  await expect(daConta.getByText(/Padaria Exemplo/i).filter({ visible: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Cartão de crédito" }).getByRole("button", { name: /Cartão de crédito/ })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("region", { name: "Cartão de crédito" }).getByRole("button", { name: /Cartão de crédito/ }).click();
  await expect(page.getByRole("region", { name: "Cartão de crédito" }).getByText("iFood - NuPay").filter({ visible: true }).first()).toBeVisible();

  // Filtro Cartão: só o bloco do cartão
  await page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Cartão" }).click();
  await expect(page.getByRole("region", { name: "Cartão de crédito" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Conta · débito, Pix e dinheiro" })).toHaveCount(0);
});
