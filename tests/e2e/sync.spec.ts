import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { EMAIL_TESTE } from "./constantes";
import { entrar } from "./helpers";
import { urlAdminTeste } from "../helpers/supabase-local";
import { CRON_SECRET_TESTE, PORTA_PLUGGY } from "../../playwright.config";

// Sincronização automática (Parte 6) contra o Pluggy falso (tests/e2e/pluggy-falso.mjs).

async function modoPluggy(modo: "normal" | "expirado") {
  await fetch(`http://localhost:${PORTA_PLUGGY}/__modo`, { method: "POST", body: JSON.stringify({ modo }) });
}

async function comBanco<T>(f: (admin: postgres.Sql) => Promise<T>): Promise<T> {
  const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
  try {
    return await f(admin);
  } finally {
    await admin.end();
  }
}

async function limpar() {
  await comBanco(async (a) => {
    await a`truncate transacoes, importacoes, regras, fixos, analises, sincronizacoes, compromissos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
    // Contas como no seed (as do Itaú nascem no sync)
    await a`delete from contas where nome not in ('Nubank cartão', 'Nubank conta', 'Dinheiro')`;
    await a`update contas set pluggy_hash = null, historico_completo = false`;
  });
}

test.beforeEach(async () => {
  await modoPluggy("normal");
  await limpar();
});

test.afterAll(async () => {
  await modoPluggy("normal");
  await limpar();
});

test("Ajustes pelo menu → Sincronizar agora: os lançamentos entram uma vez só e aparecem em Gastos", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  const menu = page.getByRole("navigation", { name: "Principal" });
  await menu.getByRole("link", { name: "Ajustes" }).click();
  await expect(page).toHaveURL(/\/ajustes/);

  const painel = page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" });
  await expect(painel.getByText("Ainda não sincronizou. Roda sozinha todo dia às 6h.")).toBeVisible();

  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: 9 lançamentos novos.")).toBeVisible();
  await expect(painel.getByTestId("sync-linha")).toHaveText(/^Última: hoje às \d\d:\d\d · 9 lançamentos novos$/);
  await expect(painel.getByTestId("sync-bancos")).toHaveText("Bancos: Itaú (conta) · Nubank (conta e cartão)");

  // De novo: nada duplica
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: nada novo.")).toBeVisible();
  const linhas = await comBanco((a) => a<{ n: number; mes: string }[]>`
    select count(*)::int as n, max(mes_referencia) as mes from transacoes t join contas c on c.id = t.conta_id where c.tipo = 'cartao'`);
  expect(linhas[0].n).toBe(2);
  expect(await comBanco(async (a) => (await a`select count(*)::int as n from transacoes`)[0].n)).toBe(9);

  // A compra do cartão conta no mês da fatura aberta
  await page.goto(`/gastos?mes=${linhas[0].mes}`);
  await expect(page.getByText("Padaria Exemplo").filter({ visible: true }).first()).toBeVisible();
  // Sem arquivo importado, o texto da fatura sai do dia do vencimento que o banco informou (aberta: fecha 7 dias antes)
  await expect(page.getByRole("region", { name: "Cartão de crédito" })).toContainText(/Fatura que vence em \d\d\/\d\d \(aberta, fecha em \d\d\/\d\d\)/);
});

test("autorização vencida no Meu Pluggy: aviso para reconectar, sem erro", async ({ page }) => {
  await modoPluggy("expirado");
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  const painel = page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" });
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByRole("alert")).toContainText("A autorização de um dos bancos no Meu Pluggy venceu ou foi revogada");
  // O Nubank (vencido) não lê nada; o Itaú segue normal
  const porBanco = await comBanco((a) => a<{ banco: string; n: number }[]>`
    select c.banco, count(*)::int as n from transacoes t join contas c on c.id = t.conta_id group by 1 order by 1`);
  expect(porBanco).toEqual([{ banco: "Itaú", n: 2 }]);
});

test("/api/sync: o cron só passa com o CRON_SECRET; o botão exige sessão", async ({ request }) => {
  expect((await request.get("/api/sync")).status()).toBe(401);
  expect((await request.get("/api/sync", { headers: { Authorization: "Bearer errado-errado-errado" } })).status()).toBe(401);
  expect((await request.post("/api/sync")).status()).toBe(401);
  const ok = await request.get("/api/sync", { headers: { Authorization: `Bearer ${CRON_SECRET_TESTE}` } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ situacao: "ok", inseridas: 9 });
  const [{ origem }] = await comBanco((a) => a<{ origem: string }[]>`select origem from sincronizacoes order by id desc limit 1`);
  expect(origem).toBe("cron");
});

test("Itaú e Nubank em Gastos: filtro por banco, e o Pix entre as suas contas não vira gasto nem entrada", async ({ page, isMobile }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" }).getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(page.getByText("Pronto: 9 lançamentos novos.")).toBeVisible();
  const [{ mes }] = await comBanco((a) => a<{ mes: string }[]>`select max(t.mes_referencia) as mes from transacoes t join contas c on c.id = t.conta_id where c.tipo = 'conta'`);

  // Gastos: a compra do Itaú aparece com o banco; o Pix de 200 para o Itaú não é gasto
  await page.goto(`/gastos?mes=${mes}`);
  const bancos = page.getByRole("navigation", { name: "Banco" });
  await expect(bancos.getByRole("link", { name: "Itaú" })).toBeVisible();
  await expect(page.getByText("Mercado Itaú Exemplo").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/EU MESMO/i).filter({ visible: true })).toHaveCount(0);

  // Só o Itaú
  await bancos.getByRole("link", { name: "Itaú" }).click();
  await expect(page).toHaveURL(/banco=Ita/);
  await expect(page.getByText("Mercado Itaú Exemplo").filter({ visible: true }).first()).toBeVisible();

  // Entradas: só a de 1.500 (o Pix que chegou no Itaú é seu)
  await page.goto(`/gastos?mes=${mes}&ver=entradas`);
  await expect(page.getByText("Transferência recebida").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/PIX RECEBIDO EU MESMO/i).filter({ visible: true })).toHaveCount(0);

  // Extrato das duas contas: as transferências aparecem como "entre suas contas" e se anulam
  await page.goto(`/gastos?mes=${mes}&ver=extrato`);
  await expect(page.getByText("Entre suas contas · fora do total").filter({ visible: true })).toHaveCount(2);
  if (isMobile) await expect(page.getByText("4 movimentos nas suas contas")).toBeVisible();
  else await expect(page.getByRole("heading", { name: "Suas contas no mês" })).toBeVisible();
  await page.getByRole("navigation", { name: "Banco" }).getByRole("link", { name: "Nubank" }).click();
  await expect(page.getByText("Entre suas contas · fora do total").filter({ visible: true })).toHaveCount(1);
  if (isMobile) await expect(page.getByText("2 movimentos na conta Nubank")).toBeVisible();
  else {
    await expect(page.getByRole("heading", { name: "Conta Nubank no mês" })).toBeVisible();
    await expect(page.getByText("Foi para outra conta sua")).toBeVisible();
  }
});

test("Mês: 'Nas suas contas' mostra o saldo do Nubank e do Itaú e o que saiu no débito/Pix", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" }).getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(page.getByText("Pronto: 9 lançamentos novos.")).toBeVisible();

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mês" }).click();
  const bloco = page.getByRole("region", { name: "Nas suas contas" });
  await expect(bloco).toBeVisible();
  await expect(bloco.getByTestId("contas-total").locator("[data-valor-final]")).toHaveAttribute("data-valor-final", "R$ 1.250");
  const itau = bloco.getByRole("link", { name: /^Itaú/ });
  await expect(itau).toContainText("R$ 250,00");
  await expect(itau).toContainText("saiu R$ 15 no débito/Pix neste mês"); // o Pix de 200 que chegou é seu: não conta
  await expect(bloco.getByRole("link", { name: /^Nubank/ })).toContainText("nada saiu no débito/Pix neste mês"); // o Pix para o Itaú também não
  await expect(bloco.getByText(/^Saldo informado pelos bancos · atualizado hoje às/)).toBeVisible();

  // A linha leva ao extrato daquele banco
  await itau.click();
  await expect(page).toHaveURL(/ver=extrato&banco=Ita/);
});

test("Mês sem nada sincronizado: o bloco não aparece", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Nas suas contas" })).toHaveCount(0);
});

test("Mês → Próximos meses: saldo projetado, parcelas já comprometidas e cobranças de todo mês", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" }).getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(page.getByText("Pronto: 9 lançamentos novos.")).toBeVisible();

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mês" }).click();
  const proximos = page.getByRole("region", { name: "Próximos meses" });
  await expect(proximos).toBeVisible();
  await expect(proximos.getByRole("region", { name: /Deve sobrar nas contas no dia \d+/ })).toBeVisible();
  await expect(proximos.getByText("Nas contas hoje")).toBeVisible();

  const parcelas = proximos.getByRole("region", { name: "Já comprometido com parcelas" });
  await expect(parcelas.getByText("R$ 80")).toBeVisible();
  await expect(parcelas.getByText("Parcelas que o banco já informou.")).toBeVisible();

  const cobrancas = proximos.getByRole("region", { name: "Cobranças todo mês" });
  await expect(cobrancas.getByText("ACADEMIA EXEMPLO")).toBeVisible();
  await expect(cobrancas.getByTestId("recorrentes-total")).toHaveText("R$ 100/mês");
});

test("arquivo e banco com a mesma compra em valor diferente: Conferir duplicados, 'ficar com este', e não volta", async ({ page }) => {
  await entrar(page, EMAIL_TESTE);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const vence = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  // A fatura (arquivo) tem a Netflix com outro valor (ex.: compra em dólar com IOF): o casamento automático não pega
  const csv = ["date,title,amount", `${hoje},Netflix.com,"54,00"`].join("\n");
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({ name: `Nubank_${vence}.csv`, mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: /^Importar \d+ gastos?$/ }).click();
  await expect(page.getByRole("status")).toContainText("importad");

  await page.goto("/ajustes");
  const painel = page.getByRole("region", { name: "SINCRONIZAÇÃO AUTOMÁTICA" });
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: 9 lançamentos novos. ⚠ 1 possível duplicado para conferir em Gastos.")).toBeVisible();

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Gastos" }).click();
  await page.getByRole("link", { name: "⚠ 1 possível duplicado para conferir" }).click();
  const netflix = page.getByRole("region", { name: /Possível duplicado: Netflix/i });
  await expect(netflix.getByText("a mesma compra veio do arquivo e do banco, com o valor ou o dia diferente")).toBeVisible();
  await expect(netflix.getByText("54,00", { exact: true })).toBeVisible();
  await expect(netflix.getByText("55,90", { exact: true })).toBeVisible();
  await netflix.getByRole("listitem").filter({ hasText: "veio do banco" }).getByRole("button", { name: "É duplicado: ficar com este" }).click();
  await expect(page.getByRole("status")).toContainText("1 cópia apagada, ficou um.");
  await expect(page.getByTestId("dup-resumo")).toHaveText("Nenhum possível duplicado. Tudo certo por aqui.");

  // Fica a do banco; sincronizar de novo não traz nada de volta
  await page.goto("/ajustes");
  await painel.getByRole("button", { name: "Sincronizar agora" }).click();
  await expect(painel.getByText("Pronto: nada novo.")).toBeVisible();
  const netflixNoBanco = await comBanco((a) => a<{ formato: string }[]>`
    select i.formato from transacoes t join importacoes i on i.id = t.importacao_id join contas c on c.id = t.conta_id
     where c.tipo = 'cartao' and t.data >= current_date - 2 and i.formato in ('csv', 'pluggy')`);
  expect(netflixNoBanco.map((x) => x.formato).sort()).toEqual(["pluggy", "pluggy"]); // Netflix e Padaria, as duas do banco
});
