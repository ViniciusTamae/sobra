import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Testes de integração: Supabase local (`npx supabase start`), banco de testes próprio (sobra_teste). Nunca produção. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/int/**/*.int.test.ts"],
    globalSetup: ["tests/int/global-setup.ts"],
    environment: "node",
    testTimeout: 20_000,
    // Nunca IA nem Pluggy de verdade, mesmo com o .env.local carregado no terminal: cada teste liga o que precisa (simulado).
    env: { CLOUDFLARE_ACCOUNT_ID: "", CLOUDFLARE_AI_TOKEN: "", PLUGGY_CLIENT_ID: "", PLUGGY_CLIENT_SECRET: "", PLUGGY_ITEM_ID: "", CRON_SECRET: "" },
    fileParallelism: false,
  },
});
