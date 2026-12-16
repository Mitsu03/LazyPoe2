import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { parseItem } from "./parser";
import type { ModData } from "./possible-mods";
import { gradeOf, itemGrades, modTypes, ruleClasses, ruleFamilies, ruleFor, withRule, type ItemRules } from "./item-rules";

const data = modData as unknown as ModData;
const gloves = parseItem(rareGloves)!;

describe("item rules", () => {
  it("grades a tier: good up to green, fair up to orange, low beyond", () => {
    const rule = { type: "# to maximum life", itemClass: "", green: 2, orange: 6 };
    expect([1, 2, 3, 6, 7].map((t) => gradeOf(rule, t))).toEqual(["good", "good", "fair", "fair", "low"]);
    expect(gradeOf(undefined, 1)).toBeUndefined();
    expect(gradeOf(rule, undefined)).toBeUndefined();
  });

  it("picks the rule as the mode says: global, exceptions or by item type", () => {
    const rules: ItemRules = {
      mode: "global",
      rules: [
        { type: "# to maximum life", itemClass: "", green: 2, orange: 5 },
        { type: "# to maximum life", itemClass: "Helmets", green: 4, orange: 8 },
      ],
    };
    expect(ruleFor(rules, "# to maximum life", "Helmets")?.green).toBe(2);
    expect(ruleFor({ ...rules, mode: "exceptions" }, "# to maximum life", "Helmets")?.green).toBe(4);
    expect(ruleFor({ ...rules, mode: "exceptions" }, "# to maximum life", "Gloves")?.green).toBe(2);
    expect(ruleFor({ ...rules, mode: "perType" }, "# to maximum life", "Gloves")).toBeUndefined();
    expect(ruleFor({ ...rules, mode: "perType" }, "# to maximum life", "Helmets")?.green).toBe(4);
  });

  it("sets, replaces and removes a rule, orange never below green", () => {
    let rules: ItemRules = { mode: "global", rules: [] };
    rules = withRule(rules, "# to maximum life", "", { green: 3, orange: 1 });
    expect(rules.rules).toEqual([{ type: "# to maximum life", itemClass: "", green: 3, orange: 3 }]);
    rules = withRule(rules, "# to maximum life", "", { green: 1, orange: 4 });
    expect(rules.rules).toEqual([{ type: "# to maximum life", itemClass: "", green: 1, orange: 4 }]);
    expect(withRule(rules, "# to maximum life", "", null).rules).toEqual([]);
  });

  it("finds each modifier's family on a real item and colours it", () => {
    const types = modTypes(gloves, data);
    const life = gloves.mods.findIndex((m) => m.lines.some((l) => l.includes("maximum Life")));
    // Minstrel's: a hybrid (life, evasion, energy shield), a family of its own.
    expect(types[life]).toBe("#% increased evasion and energy shield / # to maximum life");
    // The fire resistance is Tier 5.
    const fire = gloves.mods.findIndex((m) => m.lines.some((l) => l.includes("Fire Resistance")));
    expect(types[fire]).toBe("#% to fire resistance");
    const grades = itemGrades(gloves, data, { mode: "global", rules: [{ type: "#% to fire resistance", itemClass: "", green: 2, orange: 4 }] });
    expect(grades[fire]).toBe("low");
    expect(grades.filter(Boolean)).toHaveLength(1);
  });

  it("lists every equipment family with the item types it rolls on", () => {
    const families = ruleFamilies(data);
    const life = families.find((f) => f.type === "# to maximum life")!;
    expect(life.text).toBe("# to maximum Life");
    expect(life.classes).toContain("Helmets");
    expect(life.classes).toContain("Gloves");
    expect(life.tiers).toBeGreaterThan(5);
    expect(ruleClasses(data)).toContain("Body Armours");
    expect(ruleClasses(data)).not.toContain("Glovess");
  });

  it("merges modifiers with the same text: one row, one rule", () => {
    const families = ruleFamilies(data);
    const accuracy = families.filter((f) => f.text === "# to Accuracy Rating");
    expect(accuracy).toHaveLength(1);
    expect(accuracy[0].classes).toEqual(expect.arrayContaining(["Gloves", "Bows"]));
    expect(new Set(families.map((f) => f.type)).size).toBe(families.length);
  });
});
