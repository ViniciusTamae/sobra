import { expect, type Page } from "@playwright/test";
import { localSupabase } from "../helpers/supabase-local";

type MailpitMsg = { ID: string; Created: string; To: { Address: string }[] };

/** Espera o e-mail do link mágico chegar no Mailpit e devolve o link. */
export async function buscarLinkMagico(email: string, depoisDe: Date): Promise<string> {
  const { mailpitUrl } = localSupabase();
  let link: string | undefined;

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
        const corpo = `${det.HTML}\n${det.Text}`;
        const m = corpo.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+/);
        link = m?.[0].replaceAll("&amp;", "&");
        return !!link;
      },
      { timeout: 15_000, message: "e-mail do link mágico não chegou no Mailpit" },
    )
    .toBe(true);

  return link!;
}

/** Faz login pelo link mágico e termina na tela inicial. */
export async function entrar(page: Page, email: string) {
  await page.goto("/entrar");
  const inicio = new Date(Date.now() - 1000);
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber link de acesso" }).click();
  await expect(page.getByRole("status")).toContainText("Link enviado");
  const link = await buscarLinkMagico(email, inicio);
  await page.goto(link);
  await expect(page).toHaveURL(/\/$/);
}
