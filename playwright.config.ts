import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { localSupabase, prepararBancoLocal } from "./tests/helpers/supabase-local";

/** E-mail autorizado só nos testes (o servidor de teste sobe com esta lista). */
export const EMAIL_TESTE = "teste@sobra.local";
const PORTA = 3100;
const sb = localSupabase();
// Banco local preparado com o e-mail de teste; chave de criptografia descartável por execução.
const DATABASE_URL = prepararBancoLocal(EMAIL_TESTE);
const DATA_ENCRYPTION_KEY = process.env.E2E_DATA_ENCRYPTION_KEY ?? (process.env.E2E_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64"));

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORTA}`,
    trace: "retain-on-failure",
    locale: "pt-BR",
  },
  projects: [
    {
      name: "celular",
      use: { browserName: "chromium", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
    {
      name: "computador",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    // No CI roda o build de produção; localmente, o servidor de desenvolvimento.
    command: process.env.CI ? `npx next start -p ${PORTA}` : `npx next dev -p ${PORTA}`,
    url: `http://localhost:${PORTA}/entrar`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: sb.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: sb.anonKey,
      DATABASE_URL,
      DATA_ENCRYPTION_KEY,
    },
  },
});
