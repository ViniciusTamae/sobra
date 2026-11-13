import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// Tudo fictício: fixtures de exemplo e aplicações "Exemplo".
async function limpar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos, reserva_posicoes, reserva_movimentos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin.end();
}
test.beforeEach(limpar);
test.afterAll(limpar);

async function importar(page: Page, nome: string) {
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", nome));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
}

async function criar(page: Page, corpo: object): Promise<number> {
  const r = await page.request.post("/api/reserva/posicoes", { data: corpo });
  expect(r.status()).toBe(201);
  return (await r.json()).id;
}

const main = (page: Page) => page.getByRole("main");
const guardado = (page: Page) => main(page).getByRole("region", { name: "Guardado" });

test("menu leva à Reserva mesmo com o banco vazio (celular e computador)", async ({ page, isMobile }) => {
  // Bug: no celular a única entrada era o bloco da aba Mês, que some quando o mês não tem dados
  await entrar(page, EMAIL_TESTE);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Nada em / })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Principal" });
  await menu.getByRole("link", { name: "Reserva" }).click();
  await expect(page).toHaveURL(/\/reserva$/);
  await expect(page.getByRole("heading", { name: "Reserva de emergência", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Reserva" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Nenhuma aplicação cadastrada")).toBeVisible();
  if (isMobile) {
    // 5 abas cabem lado a lado, sem cortar texto
    await expect(menu.getByRole("link")).toHaveCount(5);
    for (const l of await menu.getByRole("link").all()) {
      expect(await l.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  }
});

test("Mês → bloco da reserva → tela; navegação certa em cada tamanho", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.goto("/?mes=2026-10");
  await main(page).getByRole("link", { name: "Ver reserva de emergência" }).click();
  await expect(page).toHaveURL(/\/reserva$/);
  await expect(page.getByRole("heading", { name: "Reserva de emergência", level: 1 })).toBeVisible();

  if (isMobile) {
    // Aba "Reserva" ativa; "← Mês" volta
    const barra = page.getByRole("navigation", { name: "Principal" });
    await expect(barra.getByRole("link")).toHaveCount(5);
    await expect(barra.getByRole("link", { name: "Reserva" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("navigation", { name: "Reserva" }).getByRole("link", { name: "Mês" }).click();
    await expect(page).toHaveURL(/\/$/);
  } else {
    const lateral = page.getByRole("navigation", { name: "Principal" });
    await expect(lateral.getByRole("link", { name: "Reserva" })).toHaveAttribute("aria-current", "page");
    // Ordem: Mês, Reserva, Gastos
    const ys = await Promise.all(["Mês", "Reserva", "Gastos"].map(async (n) => (await lateral.getByRole("link", { name: n }).boundingBox())!.y));
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
    await main(page).getByRole("button", { name: "Editar meta" }).filter({ visible: true }).click();
    await expect(page.getByRole("dialog", { name: "Meta da reserva" })).toContainText("Meses de custo fixo");
  }
});

test("vazio → cadastrar aplicações → aporte de R$ 100 sobe o valor → marcar como aplicado some a dica", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await page.goto("/reserva");

  // Vazio
  await expect(guardado(page)).toContainText("R$ 0");
  await expect(page.getByText("Nenhuma aplicação cadastrada")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Reserva cobre 0,0 de 6 meses$/ })).toBeVisible();

  // Primeira aplicação
  await page.getByRole("button", { name: "Adicionar onde está o dinheiro" }).click();
  let d = page.getByRole("dialog", { name: "Onde está o dinheiro" });
  await d.getByLabel("Nome").fill("Caixinha Exemplo");
  await d.getByLabel("Instituição (opcional)").fill("Banco Exemplo");
  await d.getByLabel("Saldo hoje (R$)").fill("2.000,00");
  await d.getByRole("button", { name: "Adicionar" }).click();
  await expect(d).toBeHidden();

  // Dinheiro parado ("a aplicar")
  await page.getByRole("button", { name: "+ Adicionar aplicação" }).click();
  d = page.getByRole("dialog", { name: "Onde está o dinheiro" });
  await d.getByLabel(/A aplicar/).check();
  await d.getByLabel("Nome").fill("Dinheiro parado");
  await d.getByLabel("Saldo hoje (R$)").fill("3.000,00");
  await d.getByRole("button", { name: "Adicionar" }).click();
  await expect(d).toBeHidden();

  await expect(guardado(page)).toContainText("R$ 5.000");
  await expect(main(page).getByText("Dinheiro parado — a aplicar").filter({ visible: true })).toBeVisible();
  const dica = page.getByRole("complementary", { name: "Dica" });
  await expect(dica).toContainText("Dinheiro parado");
  await expect(dica).toContainText("ainda está na conta corrente");
  const api = await (await page.request.get("/api/reserva")).json();
  await expect(dica).toContainText(`de ${api.pctMetaSoAplicado}% para ${api.pctMeta}% da meta`);

  // Aporte de R$ 100 na Caixinha
  await main(page).getByRole("button", { name: "Registrar aporte" }).filter({ visible: true }).click();
  d = page.getByRole("dialog", { name: "Registrar aporte" });
  await d.getByLabel("Valor (R$)").fill("100");
  await expect(d.getByLabel("Onde")).toHaveValue(String(api.posicoes[0].id));
  await d.getByRole("button", { name: "Salvar aporte" }).click();
  await expect(d).toBeHidden();
  await expect(guardado(page)).toContainText("R$ 5.100");

  // Marcar o dinheiro parado como aplicado na Caixinha → dica some
  await main(page).getByRole("button", { name: /Dinheiro parado/ }).filter({ visible: true }).first().click();
  d = page.getByRole("dialog", { name: "Dinheiro parado" });
  await d.getByLabel("Para qual aplicação foi?").selectOption({ label: "Caixinha Exemplo" });
  await d.getByRole("button", { name: "Marcar como aplicado" }).click();
  await expect(d).toBeHidden();
  await expect(dica).toBeHidden();
  await expect(guardado(page)).toContainText("R$ 5.100");
  const lista = isMobile ? main(page).locator("ul").filter({ hasText: "Caixinha Exemplo" }) : main(page).locator("table");
  await expect(lista.filter({ visible: true })).toContainText("5.100,00");

  // Com saldo zero, a linha pode ser excluída
  await main(page).getByRole("button", { name: /Dinheiro parado/ }).filter({ visible: true }).first().click();
  d = page.getByRole("dialog", { name: "Dinheiro parado" });
  await d.getByRole("button", { name: "Excluir aplicação" }).click();
  await d.getByRole("button", { name: "Excluir de vez" }).click();
  await expect(d).toBeHidden();
  await expect(main(page).getByText("Dinheiro parado — a aplicar")).toHaveCount(0);

  // Dados da aplicação: resgate, cor e extrato
  await main(page).getByRole("button", { name: /Caixinha Exemplo/ }).filter({ visible: true }).first().click();
  d = page.getByRole("dialog", { name: "Caixinha Exemplo" });
  await expect(d.getByText("R$ 5.100,00")).toBeVisible();
  // Nada passa da largura da janela (no celular a grade de uma coluna esticava e cortava o "Atualizar")
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(d.getByRole("button", { name: "Atualizar" })).toBeInViewport({ ratio: 1 });
  await expect(d.getByRole("switch", { name: "Recebe o extrato" })).toBeChecked(); // a 1ª aplicada recebe
  // Com saldo, excluir avisa quanto sai da reserva; "Manter" desiste
  await d.getByRole("button", { name: "Excluir aplicação" }).click();
  await expect(d.getByRole("alertdialog")).toContainText("O saldo de R$ 5.100,00 sai da reserva");
  await expect(d.getByRole("button", { name: "Excluir de vez" })).toBeInViewport({ ratio: 1 });
  await d.getByRole("button", { name: "Manter" }).click();
  await expect(d.getByRole("alertdialog")).toHaveCount(0);
  await d.getByText("D+1", { exact: true }).click();
  await d.getByLabel("Cor #8E4162").check({ force: true });
  await d.getByRole("button", { name: "Salvar dados" }).click();
  await expect(d).toBeHidden();
  const caixinha = (await (await page.request.get("/api/reserva/posicoes")).json()).find((x: { nome: string }) => x.nome === "Caixinha Exemplo");
  expect(caixinha).toMatchObject({ liquidez: "d1", cor: "#8E4162", recebeExtrato: true });
});

test("simulador: chip R$ 2.000 troca o mês da meta e o gráfico (computador); celular mostra só a frase", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await criar(page, { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 300000 });
  const api = await (await page.request.get("/api/reserva")).json();
  const dois = api.simulacoes.find((s: { aporteCentavos: number }) => s.aporteCentavos === 200000);
  expect(dois).toBeTruthy();

  await page.goto("/reserva");
  if (isMobile) {
    await expect(main(page).getByRole("button", { name: /R\$ 2\.000 →/ })).toBeHidden();
    await expect(main(page).getByText(/No ritmo/).filter({ visible: true })).toBeVisible();
    // Botão fixo colado na barra de baixo (bug: a animação de entrada prendia o "fixed" à página)
    const botao = main(page).getByRole("button", { name: "Registrar aporte" }).filter({ visible: true });
    const barra = (await page.getByRole("navigation", { name: "Principal" }).boundingBox())!;
    await expect.poll(async () => Math.round(barra.y - ((await botao.boundingBox())!.y + (await botao.boundingBox())!.height))).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => Math.round(barra.y - ((await botao.boundingBox())!.y + (await botao.boundingBox())!.height))).toBeLessThanOrEqual(16);
    // Rolando até o fim, a caixa da projeção aparece inteira acima do botão
    const caixa = main(page).getByText(/No ritmo/).filter({ visible: true });
    await caixa.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(async () => (await caixa.boundingBox())!.y + (await caixa.boundingBox())!.height).toBeLessThanOrEqual((await botao.boundingBox())!.y);
    return;
  }
  const chip = main(page).getByRole("button", { name: `R$ 2.000 → ${dois.mesAno}` });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByRole("region", { name: "A meta fecha em" })).toContainText(dois.mesAno);
  const grafico = main(page).getByRole("img", { name: /^Projeção: guardando R\$ 2\.000 por mês/ });
  await expect(grafico).toContainText("meta R$ 16.508");
  await expect(main(page).getByText("guardando R$ 2.000/mês", { exact: true })).toBeVisible();
});

test("escrever quanto guardar por mês muda a data da meta (computador e celular)", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await criar(page, { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 300000 });
  const api = await (await page.request.get("/api/reserva")).json();
  const dois = api.simulacoes.find((s: { aporteCentavos: number }) => s.aporteCentavos === 200000);

  await page.goto("/reserva");
  const campo = main(page).getByLabel("Quanto você vai guardar por mês?").filter({ visible: true });
  await campo.fill("0");
  await expect(main(page).getByText("Escreva um valor maior que zero. Ex.: 1.500").filter({ visible: true })).toBeVisible();
  await campo.fill("2.000");
  if (isMobile) {
    await expect(main(page).getByText(`Guardando R$ 2.000/mês, a meta fecha em ${dois.mesAno}`, { exact: false }).filter({ visible: true })).toBeVisible();
  } else {
    await expect(main(page).getByRole("region", { name: "A meta fecha em" })).toContainText(dois.mesAno);
    await expect(main(page).getByText("guardando R$ 2.000/mês", { exact: true })).toBeVisible();
    // O valor digitado desmarca os chips; tocar num chip limpa o campo
    await expect(main(page).getByRole("button", { name: /R\$ 2\.000 →/ })).toHaveAttribute("aria-pressed", "false");
    await main(page).getByRole("button", { name: /R\$ 1\.000 →/ }).click();
    await expect(campo).toHaveValue("");
  }
});

test("gráfico longo não estica a página por baixo do menu lateral (bug: tabela sr-only)", async ({ page, isMobile }) => {
  test.skip(isMobile, "menu lateral só no computador");
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await page.request.patch("/api/configuracoes", { data: { mesesReserva: 24 } });
  await criar(page, { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 300000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/reserva");
  await main(page).getByLabel("Quanto você vai guardar por mês?").filter({ visible: true }).fill("1.000");
  await expect(main(page).getByRole("heading", { name: "Projeção até a meta" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const r = await page.evaluate(() => ({
    pagina: document.documentElement.scrollHeight,
    layout: Math.ceil(document.querySelector('nav[aria-label="Principal"]')!.parentElement!.getBoundingClientRect().height),
    topoMenu: document.querySelector('nav[aria-label="Principal"]')!.getBoundingClientRect().top,
  }));
  expect(r.pagina).toBeLessThanOrEqual(r.layout + 1);
  expect(r.topoMenu).toBeGreaterThanOrEqual(-1); // o menu acompanha a rolagem
});

test("Editar meta: escrever o valor vale na Reserva e no Mês; 'cálculo automático' volta (celular e computador)", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await page.goto("/reserva");
  const abrir = async () => {
    await main(page).getByRole("button", { name: "Editar meta" }).filter({ visible: true }).click();
    return page.getByRole("dialog", { name: "Meta da reserva" });
  };
  let d = await abrir();
  await expect(d).toContainText("R$ 16.508"); // automático: 6 × 2.751,36
  await d.getByLabel("Quanto quer ter guardado?").fill("22.700");
  await d.getByRole("button", { name: "Salvar meta" }).click();
  await expect(d).toContainText("Valor escolhido por você");
  await expect(d.getByRole("region", { name: "Meta da reserva de emergência" })).toContainText("R$ 22.700");
  await d.getByRole("button", { name: "Fechar" }).click();
  await expect(main(page).getByRole("region", { name: "Guardado" })).toContainText("de R$ 22.700");
  expect((await (await page.request.get("/api/configuracoes")).json()).metaReservaCentavos).toBe(2270000);

  await page.goto("/?mes=2026-10");
  await expect(main(page).getByRole("link", { name: "Ver reserva de emergência" })).toContainText("de R$ 22.700");

  await page.goto("/reserva");
  d = await abrir();
  await expect(d.getByLabel("Quanto quer ter guardado?")).toHaveValue("22.700,00");
  await d.getByRole("button", { name: /^Usar o cálculo automático/ }).click();
  await expect(d.getByRole("region", { name: "Meta da reserva de emergência" })).toContainText("R$ 16.508");
  await expect(d).toContainText("6 meses × custo fixo");
  expect((await (await page.request.get("/api/configuracoes")).json()).metaReservaCentavos).toBeNull();

  // Valor inválido não grava
  await d.getByLabel("Quanto quer ter guardado?").fill("abc");
  await d.getByRole("button", { name: "Salvar meta" }).click();
  await expect(d.getByRole("alert")).toContainText("Escreva a meta em reais");
});

test("meta atingida: blocos cheios, sem gráfico nem simulador", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await criar(page, { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 5_000_000 });
  await page.goto("/reserva");
  await expect(main(page).getByText(/^Meta atingida\. A reserva cobre/).filter({ visible: true })).toBeVisible();
  await expect(main(page).getByRole("button", { name: /→/ })).toHaveCount(0);
  await expect(main(page).getByRole("heading", { name: "Projeção até a meta" })).toHaveCount(0);
});

test("API da reserva: exige sessão e valida", async ({ page, request }) => {
  expect((await request.get("/api/reserva")).status()).toBe(401);
  expect((await request.post("/api/reserva/aportes", { data: { posicaoId: 1, valorCentavos: 100, data: "2026-11-13" } })).status()).toBe(401);
  expect((await request.delete("/api/reserva/posicoes/1")).status()).toBe(401);

  await entrar(page, EMAIL_TESTE);
  const id = await criar(page, { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 1000 });
  expect((await page.request.post("/api/reserva/aportes", { data: { posicaoId: id, valorCentavos: 0, data: "2026-11-13" } })).status()).toBe(400);
  expect((await page.request.post("/api/reserva/aportes", { data: { posicaoId: 999, valorCentavos: 10, data: "2026-11-13" } })).status()).toBe(404);
  expect((await page.request.delete(`/api/reserva/posicoes/${id}`)).status()).toBe(409);
  expect((await page.request.post(`/api/reserva/posicoes/${id}/ajuste`, { data: { saldoCentavos: 0, data: "2026-11-13" } })).status()).toBe(204);
  expect((await page.request.delete(`/api/reserva/posicoes/${id}`)).status()).toBe(204);
  // Com saldo, só excluindo de propósito
  const outra = await criar(page, { nome: "Tesouro Exemplo", liquidez: "d1", status: "aplicado", saldoCentavos: 5000 });
  expect((await page.request.delete(`/api/reserva/posicoes/${outra}`)).status()).toBe(409);
  expect((await page.request.delete(`/api/reserva/posicoes/${outra}?mesmoComSaldo=1`)).status()).toBe(204);
  expect((await (await page.request.get("/api/reserva")).json()).guardadoCentavos).toBe(0);
  // Com aplicações em uso, o guardado antigo não se edita mais por /api/configuracoes
  expect((await page.request.patch("/api/configuracoes", { data: { reservaAtualCentavos: 5 } })).status()).toBe(409);
});
