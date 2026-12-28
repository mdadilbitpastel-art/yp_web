import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Only adds the tsconfig `@/*` -> `src/*` alias so tests can import
// components that use it (e.g. SignUp.tsx). Everything else = vitest defaults.
//
// Node 25+ has its own `localStorage` global, which is undefined without a
// storage file and hides the one from jsdom: switch it off in the test workers.
const nodeWebStorageOff = process.allowedNodeEnvironmentFlags.has(
  "--no-experimental-webstorage",
)
  ? ["--no-experimental-webstorage"]
  : [];

export default defineConfig({
  test: { execArgv: nodeWebStorageOff },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
