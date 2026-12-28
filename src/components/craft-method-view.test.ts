// @vitest-environment view
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Component } from "vue";
import AdvancedCrafting from "./AdvancedCrafting.vue";
import { click, createViewApp, enter, ViewNode } from "./view-nodes";
import { language } from "../i18n";
import { parseItem } from "../item/parser";
import rareGloves from "../item/fixtures/rare-gloves.txt?raw";

vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
});
beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });

function open(copy: string) {
  const root = new ViewNode("root");
  const app = createViewApp(AdvancedCrafting as Component, { item: parseItem(copy)!, units: ["exalted"], showChances: true });
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  return { root, problems, close: () => app.unmount() };
}
const family = (root: ViewNode, slot: number) => root.all("div", "slot")[slot]!.all("select", "family")[0]!;

it("guides from the goal chosen, opens the step with its omens, and follows the item and its next copy", async () => {
  const first = open(rareGloves);
  const { root } = first;
  expect(root.all("div", "body")).toHaveLength(0);
  await click(root.all("button", "toggle")[0]!);
  const go = () => root.all("div", "guide")[0]!.all("button", "apply")[0]!;
  expect(go().props.disabled).toBe(true);
  await enter(family(root, 0), "prefix:LocalEvasionAndEnergyShield");
  await enter(root.all("div", "slot")[0]!.all("select", "worst")[0]!, "2");
  await enter(family(root, 1), "suffix:FireResistance");
  expect(go().props.disabled).toBe(false);
  await click(go());
  const plan = () => root.all("div", "now")[0]!.text;
  expect(plan()).toContain("Step 5 of 12");
  expect(plan()).toContain("Fracturing Orb");
  // The worst tier accepted, not the best one.
  expect(root.all("ul", "wanted")[0]!.text).toContain("(80-91)% increased Evasion and Energy Shield");
  expect(plan()).toContain("17 %");

  // Opened, marked and added as any other step: the plan follows.
  await click(root.all("p", "action")[0]!.all("button", "apply")[0]!);
  expect(root.all("h3", "name")[0]!.text).toContain("Fracturing Orb");
  await click(root.all("button", "mod-pick")[1]!);
  await click(root.all("div", "stage")[0]!.all("button", "apply")[0]!);
  expect(plan()).toContain("Step 6 of 12");
  expect(root.all("li", "got").map((l) => l.text).join()).toContain("BIG MOD 1");
  expect(first.problems).toEqual([]);
  first.close();

  // The same item copied again in the game, in the other languages of the interface.
  for (const lang of ["fr", "es", "ru", "ko", "zh-Hant"] as const) {
    language.value = lang;
    const again = open(rareGloves.replace('{ Prefix Modifier "Unreal"', '{ Fractured Prefix Modifier "Unreal"'));
    const shown = again.root.all("div", "guide")[0]!.text;
    expect(shown).toContain({ fr: "Étape 6 sur 12", es: "Paso 6 de 12", ru: "Шаг 6 из 12", ko: "12단계 중 6단계", "zh-Hant": "步驟 6，共 12 步" }[lang]);
    expect(shown).not.toMatch(/\b(the|modifier|item|you)\b/i);
    expect(again.problems).toEqual([]);
    again.close();
  }
  language.value = "en";
});
