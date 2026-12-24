import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// A direct call would leave the other tabs looking logged in.
it("only logoutSync.ts calls /api/auth/logout", () => {
  const src = join(__dirname, "..");
  const callers = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|^components\/jobs\/src\//.test(file))
    .filter((file) => /^(?!\s*\/\/).*fetch\(\s*["'`]\/api\/auth\/logout/m.test(readFileSync(join(src, file), "utf8")));
  expect(callers).toEqual(["lib/logoutSync.ts"]);
});
