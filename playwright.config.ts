import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { localSupabase, urlAppTeste } from "./tests/helpers/supabase-local";
import { EMAIL_TESTE } from "./tests/e2e/constantes";

export { EMAIL_TESTE };
const PORTA = 3100;
export const PORTA_IA = 3199;
export const PORTA_PLUGGY = 3198;
/** Segredo do cron nos testes (o de verdade só existe na Vercel). */
export const CRON_SECRET_TESTE = "segredo-do-cron-de-teste-123";
const sb = localSupabase();
// Banco de testes (recriado no global setup); chave de criptografia descartável por execução.
const DATABASE_URL = urlAppTeste();
const DATA_ENCRYPTION_KEY = process.env.E2E_DATA_ENCRYPTION_KEY ?? (process.env.E2E_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64"));

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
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
  webServer: [
    {
      // IA falsa (formato do Cloudflare Workers AI): os testes nunca chamam a IA de verdade.
      command: `node tests/e2e/ia-falsa.mjs`,
      url: `http://localhost:${PORTA_IA}/__pedidos`,
      reuseExistingServer: false,
      env: { PORTA_IA_FALSA: String(PORTA_IA) },
    },
    {
      // Pluggy falso: os testes nunca chamam o Pluggy de verdade.
      command: `node tests/e2e/pluggy-falso.mjs`,
      url: `http://localhost:${PORTA_PLUGGY}/__saude`,
      reuseExistingServer: false,
      env: { PORTA_PLUGGY_FALSO: String(PORTA_PLUGGY) },
    },
    {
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
        CLOUDFLARE_ACCOUNT_ID: "conta-de-teste",
        CLOUDFLARE_AI_TOKEN: "token-de-teste",
        CLOUDFLARE_AI_BASE_URL: `http://localhost:${PORTA_IA}`,
        PLUGGY_CLIENT_ID: "cliente-teste",
        PLUGGY_CLIENT_SECRET: "segredo-teste",
        PLUGGY_ITEM_ID: "item-teste,item-itau",
        PLUGGY_BASE_URL: `http://localhost:${PORTA_PLUGGY}`,
        CRON_SECRET: CRON_SECRET_TESTE,
      },
    },
  ],
});
