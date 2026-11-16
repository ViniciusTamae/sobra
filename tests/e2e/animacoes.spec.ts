import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

// Micro-animações: números que contam até o valor e a abertura do Mês. Celular e computador.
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

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const reaisInteiros = (c: number) => `R$ ${inteiro.format(Math.round(Math.abs(c) / 100))}`;

test("Mês: a sobra conta até o valor do /api/resumo; a legenda acende pedaço a pedaço; a variação vem depois", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  const api = await (await page.request.get("/api/resumo?mes=2026-10")).json();
  await page.goto("/?mes=2026-10");

  const numero = page.getByRole("main").locator("p.num-grande [data-valor-final]").first();
  await expect(numero).toHaveAttribute("data-valor-final", reaisInteiros(api.totais.sobrouCentavos));
  await expect(numero).toHaveText(reaisInteiros(api.totais.sobrouCentavos));

  // Linha i da legenda acende quando o pedaço i termina: atraso = (i + 1) × duração − 0,12 s
  const tempos = await page
    .getByRole("main")
    .locator("li.cascata-acender")
    .evaluateAll((els) => els.map((e) => ({ atraso: parseFloat(getComputedStyle(e).animationDelay), dur: parseFloat(getComputedStyle(e).getPropertyValue("--dur")) / 1000 })));
  expect(tempos.length).toBe(api.legenda.length);
  tempos.forEach((t, i) => expect(t.atraso).toBeCloseTo((i + 1) * t.dur - 0.12, 2));
});

test("Mês: destacar um pedaço da barra destaca a linha da legenda (mouse no computador, toque no celular)", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.goto("/?mes=2026-10");
  const main = page.getByRole("main");
  const barra = main.getByRole("img", { name: /^Para onde foi o dinheiro/ });
  const linhas = main.locator("li.cascata-acender button");
  await expect(linhas.nth(1)).toBeVisible();

  if (isMobile) {
    await linhas.nth(1).tap();
  } else {
    await page.waitForTimeout(2000); // deixa a cascata terminar para o mouse achar o pedaço no lugar
    await barra.locator(".cascata-x").nth(1).hover();
  }
  await expect(linhas.nth(1)).toHaveAttribute("data-destaque", "sim");
  await expect(linhas.nth(0)).toHaveAttribute("data-destaque", "nao");
  await expect(barra.locator(".cascata-x").nth(1)).toHaveAttribute("data-destaque", "sim");
  await expect(barra.locator(".cascata-x").nth(0)).toHaveAttribute("data-destaque", "nao");
});

test("Reserva: guardado, meses e data da meta terminam nos valores do /api/reserva", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await page.request.post("/api/reserva/posicoes", { data: { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 300000 } });
  const api = await (await page.request.get("/api/reserva")).json();
  await page.goto("/reserva");
  const main = page.getByRole("main");
  await expect(main.getByRole("region", { name: "Guardado" })).toContainText("R$ 3.000");
  await expect(main.getByRole("heading", { name: /^Cobre / })).toContainText(String(api.mesesCobertos).replace(".", ","));
  const dois = api.simulacoes.find((s: { aporteCentavos: number }) => s.aporteCentavos === 200000);
  await main.getByLabel("Quanto você vai guardar por mês?").filter({ visible: true }).fill("2.000");
  const isMobileTela = (page.viewportSize()?.width ?? 0) < 760;
  if (!isMobileTela) await expect(main.getByRole("region", { name: "A meta fecha em" })).toContainText(dois.mesAno);
});

test("com 'reduzir movimento' os números aparecem prontos, sem contar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  const api = await (await page.request.get("/api/resumo?mes=2026-10")).json();
  await page.goto("/?mes=2026-10");
  const numero = page.getByRole("main").locator("p.num-grande [data-valor-final]").first();
  const final = reaisInteiros(api.totais.sobrouCentavos);
  // Antes do JavaScript carregar aparece "R$ 0"; depois, direto o valor final — nunca um valor no meio
  const vistos = new Set<string>();
  await expect
    .poll(async () => {
      const t = (await numero.textContent()) ?? "";
      vistos.add(t);
      return t;
    }, { intervals: [30] })
    .toBe(final);
  expect([...vistos].filter((t) => t !== final && t !== "R$ 0")).toEqual([]);
});

// ---- Etapa B: resposta às ações ----

const lista = (page: Page, isMobile: boolean) => (isMobile ? page.locator("section[aria-label]") : page.locator("table"));

test("Gastos: excluir faz a linha sair (desliza e encolhe) antes de sumir; trocar a categoria dá um 'pop' na cor", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.goto("/gastos?mes=2026-10");
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });

  // Trocar a categoria do Drogasil para Mercado: a bolinha nova entra com "pop"
  await lista(page, isMobile).getByText("Drogasil").filter({ visible: true }).first().click();
  await detalhes.getByRole("button", { name: "Mercado" }).click();
  await detalhes.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(detalhes).toBeHidden();
  await expect(page.locator('[data-mudou="sim"]').filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('[data-mudou="sim"].pop').filter({ visible: true })).toHaveCount(1);

  // Excluir o Drogasil: a linha fica marcada saindo e depois some
  await lista(page, isMobile).getByText("Drogasil").filter({ visible: true }).first().click();
  await detalhes.getByRole("button", { name: "Excluir" }).click();
  await detalhes.getByRole("button", { name: "Excluir de vez" }).click();
  await expect(page.locator('[data-saindo="sim"]').filter({ visible: true })).toHaveCount(1);
  await expect(lista(page, isMobile).getByText("Drogasil").filter({ visible: true })).toHaveCount(0);
});

test("Para revisar (computador): o item resolvido sai e o contador desce", async ({ page, isMobile }) => {
  test.skip(isMobile, "o bloco Para revisar é do computador");
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await importar(page, "nubank-conta-exemplo.csv");
  await page.goto("/gastos?mes=2026-10");
  const revisar = page.getByRole("region", { name: "Para revisar" });
  const contador = revisar.locator("[data-contador-revisar]");
  const antes = Number(await contador.textContent());
  test.skip(antes === 0, "sem gastos para revisar nos exemplos");

  await revisar.getByRole("button", { name: /^(escolher|outra)…$/ }).first().click();
  const d = page.getByRole("dialog", { name: "Escolher categoria" });
  await d.locator('button[aria-pressed="false"]').first().click(); // qualquer categoria
  await d.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(revisar.locator('li[data-saindo="sim"]')).toHaveCount(1);
  await expect(contador).toHaveText(String(antes - 1));
  await expect(contador).toHaveClass(/\bpop\b/);
});

test("Importar: o ✓ se desenha e o número de importadas conta até o total", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  const status = page.getByRole("status");
  await expect(status.locator("path.desenhar")).toHaveCount(1);
  await expect(status).toContainText(/\d+ transações importadas\./);
  const final = await status.locator("[data-valor-final]").getAttribute("data-valor-final");
  await expect(status.locator("[data-valor-final]")).toHaveText(final!);
});

test("Reserva: depois de um aporte o guardado conta do valor antigo até o novo (não volta a zero); blocos e barras mudam deslizando", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.request.post("/api/reserva/posicoes", { data: { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 300000 } });
  await page.goto("/reserva");
  const guardado = page.getByRole("main").getByRole("region", { name: "Guardado" }).locator("[data-valor-final]").first();
  await expect(guardado).toHaveText("R$ 3.000");

  // Transições de tamanho (em vez de pular)
  const transicao = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).transitionProperty);
  expect(await transicao('[role="img"][aria-label^="Reserva cobre"] .cascata-y')).toContain("height");

  await page.getByRole("main").getByRole("button", { name: "Registrar aporte" }).filter({ visible: true }).click();
  const d = page.getByRole("dialog", { name: "Registrar aporte" });
  await d.getByLabel("Valor (R$)").fill("1.000");
  const vistos: number[] = [];
  await d.getByRole("button", { name: "Salvar aporte" }).click();
  await expect
    .poll(async () => {
      const t = (await guardado.textContent()) ?? "";
      vistos.push(Number(t.replace(/\D/g, "")));
      return t;
    }, { intervals: [25] })
    .toBe("R$ 4.000");
  expect(Math.min(...vistos)).toBeGreaterThanOrEqual(3000);
});

// ---- Etapa D: detalhes pequenos ----

test("seletor de mês: o nome entra do lado da seta clicada", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.goto("/gastos?mes=2026-10");
  // Grava a direção e a animação do nome do mês enquanto a troca acontece (a direção some 400 ms depois:
  // olhar só no fim deixava o teste correndo contra o relógio).
  await page.evaluate(() => {
    const w = window as unknown as { __direcoes: string[]; __animacoes: string[] };
    w.__direcoes = [];
    w.__animacoes = [];
    const anotar = () => {
      const d = document.documentElement.dataset.direcaoMes;
      if (d) w.__direcoes.push(d);
      for (const el of document.querySelectorAll<HTMLElement>(".nome-do-mes")) {
        const a = getComputedStyle(el).animationName;
        if (a && a !== "none") w.__animacoes.push(a);
      }
    };
    new MutationObserver(anotar).observe(document.documentElement, { attributes: true, subtree: true, childList: true, characterData: true });
  });
  const visto = (k: "__direcoes" | "__animacoes") => page.evaluate((k) => (window as unknown as Record<string, string[]>)[k], k);

  await page.getByRole("button", { name: /^Próximo mês:/ }).first().click();
  await expect(page).toHaveURL(/mes=2026-11/);
  await expect.poll(() => visto("__direcoes")).toContain("proximo");
  await expect.poll(() => visto("__animacoes")).toContain("sobra-mes-da-direita");

  await page.getByRole("button", { name: /^Mês anterior:/ }).first().click();
  await expect(page).toHaveURL(/mes=2026-10/);
  await expect.poll(() => visto("__animacoes")).toContain("sobra-mes-da-esquerda");
  // Depois de entrar, a direção é esquecida (outra tela não anima à toa)
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.direcaoMes ?? null)).toBeNull();
});

test("meta batida: os blocos dão um pulso só", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importar(page, "nubank-exemplo.csv");
  await page.request.post("/api/reserva/posicoes", { data: { nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 9_000_000 } });
  await page.goto("/reserva");
  const blocos = page.getByRole("main").getByRole("img", { name: /^Reserva cobre/ });
  await expect(blocos).toHaveClass(/\bpulso-unico\b/);
  expect(await blocos.evaluate((e) => getComputedStyle(e).animationIterationCount)).toBe("1");
});

test("internet volta: a faixa 'Conexão de volta' desce e some sozinha", async ({ page, context }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await context.setOffline(true);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await context.setOffline(false);
  const faixa = page.getByRole("status").filter({ hasText: "Conexão de volta" });
  await expect(faixa).toBeVisible();
  await expect(faixa).toHaveClass(/\bfaixa-volta\b/);
  await expect(faixa).toHaveCount(0, { timeout: 5000 });
});
