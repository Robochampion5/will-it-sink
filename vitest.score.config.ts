import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Asks the real Gemini. Not part of the normal tests: it needs a key and uses the free limit.
// SET=tune or SET=final npx vitest run --config vitest.score.config.ts
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/score/*.score.ts"], testTimeout: 1_800_000 },
});
