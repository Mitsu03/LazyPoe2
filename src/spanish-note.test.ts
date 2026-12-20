import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyLanguage, language } from "./i18n";
import { languageSwitched, spanishNoteOpen } from "./spanish-note";

const sources = import.meta.glob(["./**/*.vue", "./**/*.ts", "!./**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const using = (text: string) => Object.keys(sources).filter((file) => sources[file]!.includes(text)).sort();

beforeEach(() => {
  spanishNoteOpen.value = false;
  vi.stubGlobal("document", { documentElement: {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
  language.value = "en";
});

it("opens on each switch to Spanish", () => {
  for (const before of ["auto", "en", "fr"] as const) {
    spanishNoteOpen.value = false;
    languageSwitched(before, "es");
    expect(spanishNoteOpen.value).toBe(true);
  }
});

it("doesn't open for English, French or automatic, nor when Spanish was already chosen", () => {
  for (const [before, after] of [["es", "en"], ["en", "fr"], ["es", "fr"], ["fr", "auto"], ["es", "es"]] as const) {
    languageSwitched(before, after);
    expect(spanishNoteOpen.value).toBe(false);
  }
});

it("doesn't open at startup with Spanish already chosen", () => {
  applyLanguage("es");
  expect(language.value).toBe("es");
  expect(spanishNoteOpen.value).toBe(false);
  // Only the language menu opens it, and only the main window shows it.
  expect(using("languageSwitched(")).toEqual(["./components/LanguagePicker.vue", "./spanish-note.ts"]);
  expect(using("<SpanishNote")).toEqual(["./views/MainView.vue"]);
});
