import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Testes unitários: funções puras de lib/, sem rede nem banco. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/int/**", "tests/e2e/**", "node_modules/**"],
    environment: "node",
    env: { CLOUDFLARE_ACCOUNT_ID: "", CLOUDFLARE_AI_TOKEN: "", PLUGGY_CLIENT_ID: "", PLUGGY_CLIENT_SECRET: "", PLUGGY_ITEM_ID: "", CRON_SECRET: "" },
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: ["lib/types.ts", "lib/supabase/**"],
      // SPEC: mínimo de 80% onde mora o dinheiro.
      thresholds: {
        "lib/parse/**": { lines: 80, branches: 80, functions: 80, statements: 80 },
        "lib/metrics.ts": { lines: 80, branches: 80, functions: 80, statements: 80 },
      },
    },
  },
});
