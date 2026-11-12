import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Testes de integração: rodam contra o Supabase local (`npx supabase start`), nunca produção. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/int/**/*.int.test.ts"],
    environment: "node",
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
