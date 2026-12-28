import { describe, expect, it } from "vitest";
import { commentImageError, commentItems, newComments } from "./feedComments";

describe("feedComments", () => {
  it("finds the comments in every known answer", () => {
    const list = [{ id: "1" }];
    for (const res of [{ data: { result: list } }, { data: list }, { result: list }, list]) {
      expect(commentItems(res)).toBe(list);
    }
    expect(commentItems(null)).toEqual([]);
    expect(commentItems({ data: null })).toEqual([]);
  });

  it("leaves out comments that are already loaded", () => {
    expect(newComments([{ id: "1" }, { _id: "2" }], [{ id: "2" }, { id: "3" }])).toEqual([{ id: "3" }]);
  });

  it("accepts an image up to 5 MB only", () => {
    const file = (type: string, size: number) => {
      const f = new File(["x"], "f", { type });
      Object.defineProperty(f, "size", { value: size });
      return f;
    };
    expect(commentImageError(file("image/png", 5 * 1024 * 1024))).toBeNull();
    expect(commentImageError(file("image/png", 5 * 1024 * 1024 + 1))).toBe("File size should be less than 5MB");
    expect(commentImageError(file("application/pdf", 10))).toBe("Please select an image file");
  });
});
