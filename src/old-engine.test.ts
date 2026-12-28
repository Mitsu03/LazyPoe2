import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error Node-only: the test reads the sources from disk
import { readFileSync, readdirSync } from "node:fs";
import { glassOf, tintOf } from "./see-through";
import { cutOff } from "./hidden-beneath";
import { diagnosticInfo } from "./diagnostic";

vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => "LazyPoe2 1.2.3\nSystem: Windows\n\n--- End of the log ---" }));
afterEach(() => vi.unstubAllGlobals());

// Some computers stay on WebView2 109, where a declaration it doesn't know draws nothing at all:
// that is how every background of the overlay disappeared (color-mix(), Chromium 111).
const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
const files = (readdirSync(new URL("./", import.meta.url), { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/")).filter((f) => /\.(vue|css|ts)$/.test(f) && !f.includes(".test."));
const uncommented = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
const styles = files.filter((f) => !f.endsWith(".ts")).map((f) => {
  const text = read(`./${f}`);
  return [f, uncommented(f.endsWith(".css") ? text : [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n"))] as const;
});

/** What came after Chromium 109, and the version it came with. */
const TOO_NEW: [string, RegExp][] = [
  ["color-mix (111)", /color-mix\(/],
  ["relative colours (119)", /\b(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(\s*from\b/],
  ["lab, lch, oklab, oklch, color() (111)", /[\s:,(](lab|lch|oklab|oklch|color)\(/],
  ["light-dark (123)", /light-dark\(/],
  ["round, mod, rem, abs, sign, sin… (111 to 138)", /[\s:,(](round|mod|rem|abs|sign|sin|cos|tan|pow|sqrt|hypot|exp|log)\(/],
  ["text-wrap (114)", /text-wrap/],
  ["field-sizing (123)", /field-sizing/],
  ["@scope, @starting-style, @position-try (117 to 125)", /@(scope|starting-style|position-try|view-transition)/],
  ["scroll-driven animations (115)", /animation-timeline|scroll-timeline|view-timeline/],
  ["anchors (125)", /anchor-name|position-anchor|\banchor\(/],
  ["unprefixed mask (120)", /[\s;{]mask(-\w+)?:/],
  ["unprefixed cross-fade", /[^-]cross-fade\(/],
];

describe("an old WebView2 (109)", () => {
  it("reads every window's style", () => {
    expect(styles.length).toBeGreaterThan(55);
    for (const [file, css] of styles) for (const [name, pattern] of TOO_NEW) expect(css.match(pattern)?.[0], `${file}: ${name}`).toBeUndefined();
  });
  it("has another way where a newer one is used", () => {
    for (const [file, css] of styles) {
      for (const [rule] of css.matchAll(/\{[^{}]*subgrid[^{}]*\}/g)) expect(rule, `${file}: columns before the subgrid (117)`).toMatch(/grid-template-columns: (?!subgrid)[^;]+; grid-template-columns: subgrid/);
      if (/scrollbar-width: none/.test(css)) expect(css, `${file}: scrollbar-width (121)`).toMatch(/::-webkit-scrollbar \{ display: none/);
    }
  });
  it("runs every script, and writes no such colour from one", () => {
    const late = /color-mix\(|\.(toSorted|toReversed|toSpliced|isWellFormed|toWellFormed)\(|(Object|Map)\.groupBy|Promise\.(withResolvers|try)|Array\.fromAsync|URL\.(canParse|parse)|AbortSignal\.any|startViewTransition|\bSet\b.*\.(union|intersection|difference|isSubsetOf)\(|RegExp\.escape|\.getOrInsert/;
    for (const f of files.filter((f) => !f.endsWith(".css"))) expect(read(`./${f}`).match(late)?.[0], f).toBeUndefined();
    expect(read("../vite.config.ts")).toContain('target: "chrome109"');
  });
});

describe("Background opacity", () => {
  const theme = uncommented(read("./theme.css"));
  const slate = uncommented(read("./slate.css"));
  const BACKGROUNDS = ["lead", "pane", "page", "raised", "field", "btn", "btn-hover", "btn-off", "sel-pane", "main1", "main2", "close", "disc", "warn-pane", "bad-pane", "good-pane", "info-pane", ...["defence", "implicit", "prefix", "suffix", "plain"].flatMap((r) => [r, `${r}-lit`])];
  it("reaches every background colour, in the four themes", () => {
    for (const name of BACKGROUNDS) {
      const values = [...`${theme}${slate}`.matchAll(new RegExp(`--${name}: ([^;]+);`, "g"))].map((m) => m[1]!);
      expect(values.length, name).toBeGreaterThan(0);
      for (const value of values) expect(value, name).toMatch(/var\(--(glass|ink-glass|deep|deeper)\)/);
    }
    for (const name of ["deep", "deeper", "stone", "stone-hover", "plate", "head"]) for (const m of slate.matchAll(new RegExp(`--${name}: ([^;]+);`, "g"))) expect(m[1], name).toMatch(/var\(--glass\)|var\(--slab-glass\)/);
  });
  it("leaves no solid background in the overlay, but its tooltips, the lists of a field and small marks", () => {
    const overlay = ["views/OverlayView.vue", ...["ItemView", "TradePanel", "TradeListings", "AdvancedTrading", "AdvancedCrafting", "CraftingView", "CraftMethodPlan", "SavedList", "MapCheckView", "MarketView", "ScreenReadView", "ExchangePicker", "ExchangeOffers", "StatPicker", "InstilPicker", "TravelInfo", "UtilityCrafts"].map((n) => `components/${n}.vue`)];
    for (const name of overlay) {
      const css = styles.find(([f]) => f === name)![1];
      expect(css.match(/background(-color)?: var\(--[\w-]+-solid\)/)?.[0], name).toBeUndefined();
    }
  });
  it("is a number the styles can use, whatever was saved", () => {
    expect([1, 0.7, 0.955, 0, 2, -1].map(glassOf)).toEqual([1, 0.7, 0.96, 0, 1, 0]);
    expect([undefined, NaN].map(glassOf)).toEqual([0.95, 0.95]);
  });
  it("gives the header the item's colour as channels, or none", () => {
    expect(tintOf("#ff8A0a")).toEqual({ "--tint-r": "255", "--tint-g": "138", "--tint-b": "10" });
    expect(tintOf(undefined)).toEqual({});
    expect(tintOf("var(--accent)")).toEqual({});
  });
  it("cuts off what goes under the header and the bottom bar, and nothing else", () => {
    expect(cutOff({ top: 100, bottom: 300 }, 60, 400)).toEqual([0, 0]);
    expect(cutOff({ top: 20, bottom: 300 }, 60, 280)).toEqual([40, 20]);
    expect(cutOff({ top: -90, bottom: 10 }, 60, 400)).toEqual([100, 0]);
    expect(cutOff({ top: 420, bottom: 450 }, 60, 400)).toEqual([0, 30]);
  });
});

it("names the engine in the diagnostic info", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Chrome/109.0.0.0 Edg/109.0.1518.140" });
  expect((await diagnosticInfo()).split("\n").slice(0, 3)).toEqual(["LazyPoe2 1.2.3", "Engine: Mozilla/5.0 Chrome/109.0.0.0 Edg/109.0.1518.140", "System: Windows"]);
});
