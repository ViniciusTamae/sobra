import { defineConfig } from "@playwright/test";
import { localSupabase } from "./tests/helpers/supabase-local";

/** E-mail autorizado só nos testes (o servidor de teste sobe com esta lista). */
export const EMAIL_TESTE = "teste@sobra.local";
const PORTA = 3100;
const sb = localSupabase();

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
      SUPABASE_SERVICE_ROLE_KEY: sb.serviceRoleKey,
      ALLOWED_EMAILS: EMAIL_TESTE,
      MAILPIT_URL: sb.mailpitUrl,
    },
  },
});
