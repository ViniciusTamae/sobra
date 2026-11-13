import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

/**
 * Layout com dados do tamanho real (descrições de Pix com nome, CPF mascarado, banco, agência e conta;
 * nomes de categoria longos). Os testes de comportamento não pegam sobreposição — estes pegam.
 * Regra: nenhuma tela rola para o lado e nenhum bloco invade o outro, em várias larguras.
 */

const LARGURAS_COMPUTADOR = [1440, 1180, 1000, 800];
const LARGURAS_CELULAR = [390, 360];
const TEMPO_DADOS = { timeout: 15_000 };

test.beforeEach(async () => {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`delete from categorias where nome like 'Teste%'`;
  // Categoria com o nome mais longo permitido (40 caracteres)
  await admin`insert into categorias (nome, cor, tipo, ordem) values ('Teste Categoria Com Nome Bem Comprido Xyz', '#17A2B8', 'variavel', 50)`;
  await admin.end();
});

/** Sem rolagem lateral e sem nenhum elemento passando da borda direita da janela. */
async function semVazamentoLateral(page: Page, onde: string) {
  const r = await page.evaluate(() => {
    const largura = document.documentElement.clientWidth;
    const fora = [...document.querySelectorAll<HTMLElement>("main *")]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) return false;
        if (el.closest("dialog:not([open])")) return false;
        // elemento dentro de algo que rola de propósito (chips de filtro) não conta
        if (el.closest("[class*='overflow-x-auto']")) return false;
        return b.right > largura + 1;
      })
      .slice(0, 3)
      .map((el) => `${el.tagName.toLowerCase()}.${(el.className || "").toString().slice(0, 40)}`);
    return { rola: document.documentElement.scrollWidth > largura + 1, fora };
  });
  expect(r, onde).toEqual({ rola: false, fora: [] });
}

/** Dois blocos não podem se sobrepor (ex.: tabela por cima do painel). */
async function semSobreposicao(page: Page, a: string, b: string, onde: string) {
  const [ra, rb] = await Promise.all([page.locator(a).first().boundingBox(), page.locator(b).first().boundingBox()]);
  if (!ra || !rb) return; // um dos dois não está visível nesta largura
  const cruza = ra.x < rb.x + rb.width - 1 && rb.x < ra.x + ra.width - 1 && ra.y < rb.y + rb.height - 1 && rb.y < ra.y + ra.height - 1;
  expect(cruza, `${onde}: "${a}" sobrepõe "${b}" (${JSON.stringify(ra)} × ${JSON.stringify(rb)})`).toBe(false);
}

/** Toda tabela visível cabe dentro do bloco que a contém. */
async function tabelasCabem(page: Page, onde: string) {
  const r = await page.evaluate(() =>
    [...document.querySelectorAll("main table")]
      .filter((t) => (t as HTMLElement).offsetParent !== null)
      .map((t) => {
        const pai = t.parentElement!.getBoundingClientRect();
        const tb = t.getBoundingClientRect();
        return tb.right <= pai.right + 1 ? null : `tabela passa ${Math.round(tb.right - pai.right)}px do bloco`;
      })
      .filter(Boolean),
  );
  expect(r, onde).toEqual([]);
}

async function importar(page: Page, arquivo: string) {
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(path.resolve("tests/fixtures", arquivo));
  await expect(page.locator("dl").first()).toBeVisible(TEMPO_DADOS);
}

test("Gastos, Importar, Mês e Ajustes não quebram com descrições longas", async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await entrar(page, EMAIL_TESTE);

  // Prévia da importação (antes de salvar) com as descrições longas
  await importar(page, "nubank-conta-longo.csv");
  for (const w of isMobile ? LARGURAS_CELULAR : LARGURAS_COMPUTADOR) {
    await page.setViewportSize({ width: w, height: 900 });
    await semVazamentoLateral(page, `importar (prévia) ${w}px`);
    await tabelasCabem(page, `importar (prévia) ${w}px`);
  }
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  const rotas = ["/gastos?mes=2026-10", "/?mes=2026-10", "/ajustes", "/importar", "/reserva"];
  for (const w of isMobile ? LARGURAS_CELULAR : LARGURAS_COMPUTADOR) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const rota of rotas) {
      await page.goto(rota);
      await expect(page.getByRole("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const onde = `${rota} ${w}px`;
      await semVazamentoLateral(page, onde);
      await tabelasCabem(page, onde);
      if (rota.startsWith("/gastos")) {
        await semSobreposicao(page, "main table", 'aside[aria-label="Resumo do filtro"]', onde);
      }
      if (rota === "/ajustes") {
        await semSobreposicao(page, 'section[aria-labelledby="categorias"]', 'section[aria-labelledby="meta"]', onde);
        await semSobreposicao(page, 'section[aria-labelledby="categorias"]', 'section[aria-labelledby="regras"]', onde);
      }
    }
  }

  // Detalhes de um gasto com descrição longa: a caixa cabe na tela
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");
  await lista.getByText(/Fulano Exemplo da Silva/i).first().click();
  const d = page.getByRole("dialog", { name: "Detalhes do gasto" });
  const caixa = await d.boundingBox();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
});
