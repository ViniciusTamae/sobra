import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";

const fixture = (nome: string) => path.resolve("tests/fixtures", nome);

// Antes e depois de cada teste: banco limpo e categorias no padrão (os testes daqui trocam fixo/variável,
// orçamento e meses; isso não pode vazar para os arquivos de teste seguintes).
test.beforeEach(restaurar);
test.afterAll(restaurar);

async function restaurar() {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin`delete from categorias where nome like 'Teste%'`;
  await admin`update categorias set orcamento_cifrado = null`;
  await admin`update categorias set tipo = 'fixo' where nome in ('Moradia','Família','Assinaturas','Educação','Impostos PJ')`;
  await admin`update categorias set tipo = 'variavel' where nome in ('Mercado','Delivery','Transporte','Saúde','Lazer')`;
  await admin.end();
}

async function importarAmbos(page: Page) {
  for (const f of ["nubank-exemplo.csv", "nubank-conta-exemplo.csv"]) {
    await page.goto("/importar");
    await page.getByLabel("Arquivo do extrato").setInputFiles(fixture(f));
    await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
    await expect(page.getByRole("status")).toBeVisible();
  }
}

test("ajustes: fixo/variável recalcula a meta na hora, meses da reserva e orçamento estourado", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  // A meta da reserva fica na tela Reserva ("Editar meta"); o que é fixo continua em Ajustes
  const abrirMeta = async () => {
    await page.goto("/reserva");
    await page.getByRole("main").getByRole("button", { name: "Editar meta" }).filter({ visible: true }).click();
    return page.getByRole("dialog", { name: "Meta da reserva" }).getByRole("region", { name: "Meta da reserva de emergência" });
  };
  let meta = await abrirMeta();
  await expect(meta).toContainText("R$ 16.508"); // 6 × 2.751,36
  await expect(page.getByRole("region", { name: "Meta da reserva de emergência" })).toHaveCount(1); // não está mais em Ajustes

  // Transporte vira fixo em Ajustes: + 249,60 por mês → 6 × 3.000,96 = 18.005,76
  await page.goto("/ajustes?mes=2026-10"); // os dados de teste são de outubro (sem ?mes=, abre no mês de hoje)
  await expect(page.getByRole("region", { name: "Meta da reserva de emergência" })).toHaveCount(0);
  await page.getByRole("button", { name: "Transporte: variável. Trocar para fixo" }).click();
  await expect(page.getByRole("button", { name: "Transporte: fixo. Trocar para variável" })).toBeVisible();
  meta = await abrirMeta();
  await expect(meta).toContainText("R$ 18.005");

  // Meses: 6 → 5 (5 × 3.000,96 = 15.004,80)
  const gravou = page.waitForResponse((r) => r.url().endsWith("/api/configuracoes") && r.request().method() === "PATCH");
  await meta.getByRole("button", { name: "Menos um mês" }).click();
  await expect(meta).toContainText("R$ 15.004");
  expect((await gravou).status()).toBe(200);
  meta = await abrirMeta();
  await expect(meta).toContainText("R$ 15.004");
  await expect(meta).toContainText("5 meses");
  await page.goto("/ajustes?mes=2026-10");

  // Orçamento de Delivery 100 com gasto de 175,40 → 175% e "passou"
  await page.getByRole("button", { name: "Orçamento de Delivery" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar Delivery" });
  await dialogo.getByLabel("Orçamento por mês (R$)").fill("100");
  await dialogo.getByRole("button", { name: "Salvar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("button", { name: "Orçamento de Delivery" })).toContainText("100");
  if (!isMobile) await expect(page.getByText("R$ 175 · 175% — passou R$ 75")).toBeVisible();
});

test("ajustes: nova categoria, regras (ver todas e apagar) e aparência", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  await page.goto("/ajustes");

  await page.getByRole("button", { name: "+ Nova categoria" }).filter({ visible: true }).click();
  const nova = page.getByRole("dialog", { name: "Nova categoria" });
  // Só cores livres: a do Moradia (#C8452A) não aparece; a primeira livre já vem marcada
  await expect(nova.locator('input[name="cor"][value="#C8452A"]')).toHaveCount(0);
  await expect(nova.locator('input[name="cor"]').first()).toBeChecked();
  await nova.getByLabel("Nome").fill("Teste Pets");
  await nova.getByRole("button", { name: "Salvar" }).click();
  await expect(nova).toBeHidden();
  await expect(page.getByRole("button", { name: "Teste Pets", exact: true })).toBeVisible();

  // Regras
  await page.getByRole("button", { name: /ver todas|Regras automáticas/ }).filter({ visible: true }).first().click();
  const regras = page.getByRole("dialog", { name: /Regras automáticas · \d+/ });
  const total = Number((await regras.getAttribute("aria-label"))!.match(/\d+/)![0]);
  await regras.getByRole("button", { name: /Apagar regra/ }).first().click();
  await expect(regras).toHaveAttribute("aria-label", `Regras automáticas · ${total - 1}`);
  await regras.getByRole("button", { name: "Fechar" }).click();

  // Aparência: escuro fica salvo neste aparelho
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("radio", { name: "Escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("radio", { name: "Escuro" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Automático" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("gastos: escolher categoria com 'usar sempre' cria a regra e aplica nos outros", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");

  await lista.getByText("Débito · PAG*JOSEMARIA").click();
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });
  await detalhes.getByRole("button", { name: "Mercado" }).click();
  await expect(detalhes.getByLabel("Trecho da descrição para a regra")).toHaveValue("JOSEMARIA");
  await detalhes.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(detalhes).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Agora em Mercado. Regra criada" })).toBeVisible();

  const regras = await (await page.request.get("/api/regras")).json();
  expect(regras[0]).toMatchObject({ padrao: "JOSEMARIA", categoriaNome: "Mercado" });
});

test("usar sempre: mostra quantos gastos o trecho pega e deixa escolher antigos e próximos, só próximos ou só os que existem", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });

  // "Só nos próximos": cria a regra e não mexe nos antigos
  const quantosPega = async () => (await (await page.request.get("/api/regras/previa?padrao=exemplo")).json()).gastos as number;
  const antes = await quantosPega();
  expect(antes).toBeGreaterThan(1);
  await lista.getByText(/colch/i).filter({ visible: true }).first().click();
  await detalhes.getByRole("button", { name: "Compras" }).click();
  const trecho = detalhes.getByLabel("Trecho da descrição para a regra");
  await trecho.fill("exemplo");
  await expect(detalhes.getByTestId("previa-regra")).toHaveText(/^Combina com \d+ gastos? sem categoria em \d+ (mês|meses)\.$/);
  await detalhes.getByRole("radio", { name: "Só nos próximos" }).click();
  await detalhes.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Agora em Compras. Regra criada para os próximos gastos." })).toBeVisible();
  expect(await quantosPega()).toBe(antes - 1); // só o próprio gasto saiu de "sem categoria"

  // Trecho que não pega nada: avisa antes de salvar
  await page.reload();
  await lista.getByText(/passagens/i).filter({ visible: true }).first().click();
  await detalhes.getByRole("button", { name: "Lazer" }).click();
  await detalhes.getByRole("checkbox", { name: /Usar sempre/ }).check(); // já categorizado pela IA: vem desligado
  await detalhes.getByLabel("Trecho da descrição para a regra").fill("nada parecido aqui");
  await expect(detalhes.getByTestId("previa-regra")).toContainText("Nenhum outro gasto sem categoria tem esse trecho");

  // "Antigos e próximos" (padrão): aplica nos que existem e diz quantos
  await detalhes.getByLabel("Trecho da descrição para a regra").fill("exemplo");
  await expect(detalhes.getByTestId("previa-regra")).toHaveText(/^Combina com \d+ gastos? sem categoria em \d+ (mês|meses)\.$/);
  await expect(detalhes.getByRole("radio", { name: "Antigos e próximos" })).toHaveAttribute("aria-checked", "true");
  await detalhes.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Agora em Lazer\. Regra criada e aplicada em mais \d+ gastos? de \d+ (mês|meses)\.$/ })).toBeVisible();
});

test("mês: gráfico 'Quanto sobrou por mês' com 6 meses, igual ao /api/resumo", async ({ page, isMobile }) => {
  test.skip(isMobile, "mesmo componente nos dois tamanhos; basta um");
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  await page.goto("/?mes=2026-10");
  const api = await (await page.request.get("/api/resumo?mes=2026-10")).json();
  expect(api.historico).toHaveLength(6);
  const grafico = page.getByRole("region", { name: "Quanto sobrou por mês" });
  await expect(grafico).toBeVisible();
  await expect(grafico).toContainText("out");
  await expect(grafico.locator("p.sr-only")).toHaveText("outubro: sobrou R$ 5");
});

test("exportar: CSV com todas as transações, pronto para o Excel", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  const res = await page.request.get("/api/exportar");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="sobra-transacoes-\d{4}-\d{2}-\d{2}\.csv"/);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const csv = await res.text();
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.trim().split("\r\n")).toHaveLength(1 + 15 + 5);

  await page.goto("/ajustes");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Exportar meus dados (CSV)" }).click();
  expect((await download).suggestedFilename()).toMatch(/^sobra-transacoes-.*\.csv$/);
});

test("novas APIs exigem sessão", async ({ request }) => {
  for (const [metodo, rota] of [
    ["get", "/api/exportar"],
    ["get", "/api/categorias"],
    ["post", "/api/categorias"],
    ["patch", "/api/categorias/1"],
    ["get", "/api/regras"],
    ["delete", "/api/regras/1"],
    ["patch", "/api/transacoes/1"],
  ] as const) {
    expect((await request[metodo](rota, { maxRedirects: 0 })).status(), `${metodo} ${rota}`).toBe(401);
  }
});

test("PWA: manifest e ícones abrem sem login", async ({ request }) => {
  const m = await request.get("/manifest.webmanifest");
  expect(m.status()).toBe(200);
  const manifest = await m.json();
  expect(manifest).toMatchObject({ name: "Sobra", display: "standalone", start_url: "/" });
  for (const i of manifest.icons) expect((await request.get(i.src)).status(), i.src).toBe(200);
  expect((await request.get("/apple-icon.png")).status()).toBe(200);
});

test("acessibilidade: nenhuma violação séria nas telas principais (claro e escuro)", async ({ page }) => {
  test.setTimeout(120_000); // 5 telas × 2 temas, cada uma esperando as animações terminarem
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    for (const rota of ["/?mes=2026-10", "/gastos?mes=2026-10", "/importar", "/ajustes", "/reserva"]) {
      await page.goto(rota);
      await page.waitForLoadState("networkidle");
      // Mede o estado final: no meio de uma animação (legenda acendendo) o contraste ainda está pela metade
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const graves = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${tema} ${rota}`).toEqual([]);
    }
  }
  await page.context().clearCookies();
  await page.goto("/entrar");
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});

test("gastos: criar categoria nova direto no 'escolher categoria'", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await importarAmbos(page);
  await page.goto("/gastos?mes=2026-10");
  const lista = isMobile ? page.locator("section[aria-label]") : page.locator("table");

  await lista.getByText("Pag*Loja do Ze").click();
  const detalhes = page.getByRole("dialog", { name: "Detalhes do gasto" });
  await detalhes.getByRole("button", { name: "+ Nova categoria" }).click();
  await detalhes.getByLabel("Nome da nova categoria").fill("Teste Bebidas");
  await detalhes.getByRole("radio", { name: "fixo (entra na meta)" }).click();
  await detalhes.getByRole("button", { name: "Criar e escolher" }).click();

  const chip = detalhes.getByRole("button", { name: /Teste Bebidas/ });
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await detalhes.getByRole("checkbox", { name: /Usar sempre/ }).uncheck();
  await detalhes.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Agora em Teste Bebidas." })).toBeVisible();

  // Nome repetido não cria outra: só escolhe a existente
  await lista.getByText("Estorno Loja Exemplo").click();
  await detalhes.getByRole("button", { name: "+ Nova categoria" }).click();
  await detalhes.getByLabel("Nome da nova categoria").fill("teste bebidas");
  await detalhes.getByRole("button", { name: "Criar e escolher" }).click();
  await expect(detalhes.getByRole("button", { name: /Teste Bebidas/ })).toHaveAttribute("aria-pressed", "true");
  await expect(detalhes.getByRole("button", { name: /Teste Bebidas/ })).toHaveCount(1);

  // E ela está em Ajustes, como fixa
  await page.goto("/ajustes");
  await expect(page.getByRole("button", { name: "Teste Bebidas: fixo. Trocar para variável" })).toBeVisible();
});

test("ajustes: categorias fixas aparecem primeiro; trocar para fixo sobe a categoria", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  const tipos = async () =>
    (await page.getByRole("button", { name: /: (fixo|variável)\. Trocar para/ }).filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "")));
  const ordem = (xs: string[]) => xs.map((x) => (/: fixo\./.test(x) ? "F" : "V")).join("");
  await expect.poll(async () => ordem(await tipos())).toMatch(/^F+V+$/);

  await page.getByRole("button", { name: "Transporte: variável. Trocar para fixo" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Transporte: fixo. Trocar para variável" }).filter({ visible: true })).toBeVisible();
  await expect.poll(async () => ordem(await tipos())).toMatch(/^F+V+$/);
});

test("ajustes: excluir categoria criada, movendo os lançamentos para outra; Investimentos/Reserva não pode", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  // Cria a categoria e coloca o Netflix nela (pela API, como a tela faz)
  const { id } = await (await page.request.post("/api/categorias", { data: { nome: "Teste Streaming", tipo: "variavel" } })).json();
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles(fixture("nubank-exemplo.csv"));
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const netflix = (await (await page.request.get("/api/transacoes?mes=2026-10&busca=netflix")).json()).transacoes[0];
  expect((await page.request.patch(`/api/transacoes/${netflix.id}`, { data: { categoriaId: id } })).ok()).toBe(true);

  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Teste Streaming", exact: true }).filter({ visible: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar Teste Streaming" });
  await dialogo.getByRole("button", { name: "Excluir categoria" }).click();
  const grupo = dialogo.getByRole("group", { name: "Excluir Teste Streaming" });
  await expect(grupo).toContainText("1 lançamento usa esta categoria");
  await grupo.getByLabel("Mover os lançamentos para").selectOption({ label: "Mover para Lazer" });
  await grupo.getByRole("button", { name: "Excluir de vez" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("button", { name: "Teste Streaming", exact: true })).toHaveCount(0);
  const depois = (await (await page.request.get("/api/transacoes?mes=2026-10&busca=netflix")).json()).transacoes[0];
  expect(depois.categoriaNome).toBe("Lazer");

  // Protegida
  await page.getByRole("button", { name: "Investimentos/Reserva", exact: true }).filter({ visible: true }).click();
  const prot = page.getByRole("dialog", { name: "Editar Investimentos/Reserva" });
  await expect(prot.getByText(/não pode ser excluída/)).toBeVisible();
  await expect(prot.getByRole("button", { name: "Excluir categoria" })).toHaveCount(0);
});

test("API de excluir categoria exige sessão", async ({ request }) => {
  expect((await request.delete("/api/categorias/1", { data: { moverPara: null } })).status()).toBe(401);
});
