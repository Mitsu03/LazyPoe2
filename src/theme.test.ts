import { describe, expect, it, vi } from "vitest";
import themeCss from "./theme.css?raw";
import { applyStartupTheme, applyTheme, normalizeTheme, THEME_CACHE_KEY } from "./theme";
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
 it("paints a new window with the last saved theme before the settings load", () => {
  const dataset: Record<string, string> = {};
  const stored = new Map<string, string>();
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
  try {
   applyStartupTheme(); // Nothing remembered yet: the main theme, like the settings default.
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal"); // Settings loaded in one window…
   expect(stored.get(THEME_CACHE_KEY)).toBe("minimal");
   dataset.theme = "amethyst"; // …a window opened later starts on Minimal, not Amethyst.
   applyStartupTheme();
   expect(dataset).toEqual({});
   stored.set(THEME_CACHE_KEY, "future");
   applyStartupTheme();
   expect(dataset.theme).toBe("amethyst");
  } finally { vi.unstubAllGlobals(); }
 });
 it("still applies the theme when local storage is unavailable", () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } });
  try {
   applyStartupTheme();
   expect(dataset.theme).toBe("amethyst");
   applyTheme("minimal");
   expect(dataset).toEqual({});
  } finally { vi.unstubAllGlobals(); }
 });
 it("keeps the overlay and price labels windows transparent in Amethyst", () => {
  const css = themeCss;
  for (const rule of css.match(/^:root\[data-theme="amethyst"\][^{\s]*\s*\{[^}]*\}/gm) ?? []) {
   if (/background/.test(rule)) expect(rule).toMatch(/:not\(\.overlay\):not\(\.labels\)/);
  }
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
