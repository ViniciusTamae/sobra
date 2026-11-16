import { expect, type Page } from "@playwright/test";
import { localSupabase } from "../helpers/supabase-local";

type MailpitMsg = { ID: string; Created: string; To: { Address: string }[] };

/** Espera o e-mail de login chegar no Mailpit e devolve o código de 6 dígitos e o link. */
export async function buscarEmailLogin(email: string, depoisDe: Date): Promise<{ codigo: string; link: string }> {
  const { mailpitUrl } = localSupabase();
  let achado: { codigo: string; link: string } | undefined;

  await expect
    .poll(
      async () => {
        const q = encodeURIComponent(`to:"${email}"`);
        const res = await fetch(`${mailpitUrl}/api/v1/search?query=${q}`);
        const { messages = [] } = (await res.json()) as { messages?: MailpitMsg[] };
        const msg = messages.find((m) => new Date(m.Created) >= depoisDe);
        if (!msg) return false;
        const det = (await (await fetch(`${mailpitUrl}/api/v1/message/${msg.ID}`)).json()) as {
          Text: string;
          HTML: string;
        };
        const link = det.HTML.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+/)?.[0].replaceAll("&amp;", "&");
        const codigo = det.Text.match(/\b(\d{6})\b/)?.[1];
        if (link && codigo) achado = { codigo, link };
        return !!achado;
      },
      { timeout: 15_000, message: "e-mail de login não chegou no Mailpit" },
    )
    .toBe(true);

  return achado!;
}

const ultimoPedido = new Map<string, number>();

/** Pede o código na tela /entrar e devolve o e-mail recebido. */
export async function pedirCodigo(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  const codigo = page.getByLabel("Código");
  // O Supabase aceita 1 pedido de código por segundo por e-mail: os testes respeitam esse intervalo.
  const espera = (ultimoPedido.get(email) ?? 0) + 1500 - Date.now();
  if (espera > 0) await page.waitForTimeout(espera);
  ultimoPedido.set(email, Date.now());
  const inicio = new Date(Date.now() - 200);
  await page.getByRole("button", { name: "Receber código de acesso" }).click();
  await expect(codigo).toBeVisible();
  return buscarEmailLogin(email, inicio);
}

/** Faz login pelo código e termina na tela inicial. */
/**
 * Entra com o código. O aviso da LeticiaIA no canto fica desligado (`avisoLeticia: false`, o padrão): ele aparece
 * sempre que há duplicado ou gasto fora do normal e cobriria a tela dos testes das outras partes do app.
 * tests/e2e/leticia.spec.ts liga e testa o aviso.
 */
export async function entrar(page: Page, email: string, { avisoLeticia = false }: { avisoLeticia?: boolean } = {}) {
  if (!avisoLeticia) await page.addInitScript(() => localStorage.setItem("sobra.leticia.sem-aviso", "1"));
  const { codigo } = await pedirCodigo(page, email);
  await page.getByLabel("Código").fill(codigo);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Quantos e-mails chegaram no Mailpit para o endereço desde `depoisDe`. */
export async function contarEmails(email: string, depoisDe: Date): Promise<number> {
  const { mailpitUrl } = localSupabase();
  const q = encodeURIComponent(`to:"${email}"`);
  const { messages = [] } = (await (await fetch(`${mailpitUrl}/api/v1/search?query=${q}`)).json()) as {
    messages?: MailpitMsg[];
  };
  return messages.filter((m) => new Date(m.Created) >= depoisDe).length;
}
