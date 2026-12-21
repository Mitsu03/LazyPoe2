import { describe, expect, it, vi } from "vitest";
import { applyTheme, normalizeTheme } from "./theme";
import { applyChanges } from "./settings";
describe("theme persistence", () => {
 it("switches repeatedly and restores the exact Original attribute state", () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  try {
   applyTheme("amethyst");
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal");
   expect(dataset).toEqual({});
   applyTheme("amethyst");
   applyTheme("future");
   expect(dataset).toEqual({ theme: "amethyst" });
  } finally { vi.unstubAllGlobals(); }
 });
 it("defaults missing and unknown values to Amethyst", () => {
  for (const value of [undefined, null, "", "future", "original", "obsidian"]) expect(normalizeTheme(value)).toBe("amethyst");
 });
 it("keeps an explicit Minimal choice and migration marker while preserving custom styles", () => {
  const before = { theme: "minimal", themeMigrated: true, noteDetails: [{ color: "#123456" }], textColors: { currentMods: "#abcdef" } };
  const saved = JSON.parse(JSON.stringify(applyChanges(before, { theme: "amethyst" })));
  expect(normalizeTheme(saved.theme)).toBe("amethyst");
  expect(saved.themeMigrated).toBe(true);
  expect(saved.noteDetails).toEqual(before.noteDetails);
  expect(saved.textColors).toEqual(before.textColors);
  expect(normalizeTheme(applyChanges(saved, { theme: "minimal" }).theme)).toBe("minimal");
 });
});
