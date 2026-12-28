import { describe, expect, it } from "vitest";
import conf from "../src-tauri/tauri.conf.json";
import guide from "./components/HelpGuide.vue?raw";
import wealth from "./components/WealthPanel.vue?raw";

// The main window at its smallest: the longest languages (Russian, French, Spanish) pushed the home page
// and the Wealth table out of it.
const narrowest = conf.app.windows.find((w) => w.label === "main")!.minWidth!;

describe("the main window at its smallest width", () => {
  it("puts the home page's texts under their names", () => {
    expect(guide).toMatch(/\.guide \{ container-type: inline-size;/);
    const [, limit, rules] = guide.match(/@container \(max-width: (\d+)em\) \{([\s\S]*?)\n\}/)!;
    expect(Number(limit) * 15).toBeGreaterThan(narrowest);
    expect(rules).toContain(".text { grid-column: 2 / -1; }");
    expect(rules).toContain(".name { white-space: normal; }");
  });
  it("tightens the Wealth table", () => {
    expect(Number(wealth.match(/@media \(max-width: (\d+)px\) \{ \.sort, td/)![1])).toBeGreaterThanOrEqual(narrowest);
  });
});
