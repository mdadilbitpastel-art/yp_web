import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast.testutil";

it("field errors on the auth pages are readable in Light theme", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const color = css.match(
    /:root:not\(\.dark\) \.content-signup-card[^{]*p\.text-red-500 \{\s*color: (#[0-9a-f]{6});/i,
  )?.[1];
  expect(color).toBeDefined();
  expect(contrastRatio(color!, "#ffffff")).toBeGreaterThanOrEqual(4.5);
});
