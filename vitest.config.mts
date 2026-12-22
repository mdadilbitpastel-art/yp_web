import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Only adds the tsconfig `@/*` -> `src/*` alias so tests can import
// components that use it (e.g. SignUp.tsx). Everything else = vitest defaults.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
