import { describe, expect, it, vi } from "vitest";
import { applyTheme, normalizeTheme } from "./theme";
import { applyChanges } from "./settings";
describe("theme persistence", () => {
 it("switches repeatedly and restores the exact Original attribute state", () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  try {
   applyTheme("obsidian");
   expect(dataset.theme).toBe("obsidian");
   applyTheme("original");
   expect(dataset).toEqual({});
   applyTheme("obsidian");
   applyTheme("future");
   expect(dataset).toEqual({});
  } finally { vi.unstubAllGlobals(); }
 });
 it("defaults missing and unknown values to Original", () => {
  for (const value of [undefined, null, "", "future", "original"]) expect(normalizeTheme(value)).toBe("original");
 });
 it("round trips the optional theme preserving custom styles", () => {
  const before = { theme: "original", noteDetails: [{ color: "#123456" }], textColors: { currentMods: "#abcdef" } };
  const saved = JSON.parse(JSON.stringify(applyChanges(before, { theme: "obsidian" })));
  expect(normalizeTheme(saved.theme)).toBe("obsidian");
  expect(saved.noteDetails).toEqual(before.noteDetails);
  expect(saved.textColors).toEqual(before.textColors);
  expect(normalizeTheme(applyChanges(saved, { theme: "original" }).theme)).toBe("original");
 });
});
