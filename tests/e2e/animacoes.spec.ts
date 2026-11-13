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
