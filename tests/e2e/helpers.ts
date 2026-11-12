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

/** Pede o código na tela /entrar e devolve o e-mail recebido. */
export async function pedirCodigo(page: Page, email: string) {
  await page.goto("/entrar");
  const inicio = new Date(Date.now() - 1000);
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código de acesso" }).click();
  await expect(page.getByLabel("Código")).toBeVisible();
  return buscarEmailLogin(email, inicio);
}

/** Faz login pelo código e termina na tela inicial. */
export async function entrar(page: Page, email: string) {
  const { codigo } = await pedirCodigo(page, email);
  await page.getByLabel("Código").fill(codigo);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}
