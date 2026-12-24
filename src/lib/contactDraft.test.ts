// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./fakeIndexedDB.testutil";
import { loadContactDraft, saveContactDraftFields, saveContactDraftFiles } from "./contactDraft";

const fields = { firstName: "Ann", lastName: "A", email: "ann@x.com", contactNumber: "", message: "Private" };
const file = new File(["x"], "id.png", { type: "image/png" });

let idb: ReturnType<typeof createFakeIndexedDB>;
beforeEach(() => {
  idb = createFakeIndexedDB();
  vi.stubGlobal("indexedDB", idb);
});
const saveAs = async (owner: string | null) => {
  await saveContactDraftFields(fields, owner);
  await saveContactDraftFiles([file], owner);
};

it("another user gets nothing, and the draft is deleted", async () => {
  await saveAs("1");
  expect(await loadContactDraft("2")).toBeNull();
  expect(idb.data.size).toBe(0);
});

it("a visitor gets nothing, but the owner still finds it after logging in again", async () => {
  await saveAs("1");
  expect(await loadContactDraft(null)).toBeNull();
  expect(await loadContactDraft("1")).toEqual({ fields, files: [file] });
});

it("a visitor's own draft survives their login", async () => {
  await saveAs(null);
  expect((await loadContactDraft("1"))?.fields).toEqual(fields);
});

it("each part has its own owner; a record from before owners existed is nobody's", async () => {
  await saveContactDraftFiles([file], "1");
  await saveContactDraftFields(fields, "2");
  expect(await loadContactDraft("2")).toEqual({ fields, files: [] });
  idb.data.set("fields", { data: fields, savedAt: Date.now() });
  expect(await loadContactDraft("2")).toBeNull();
});
