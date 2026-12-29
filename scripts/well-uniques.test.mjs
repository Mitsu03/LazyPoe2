import { expect, it } from "vitest";
import { lowestFirst, wellUniques } from "./well-uniques.mjs";

const mod = (tag, text, weight = 1) => ({ text, spawn_weights: [{ tag, weight }, { tag: "default", weight: 0 }] });

it("writes a range from its lowest value, and leaves the others as they are", () => {
  expect(lowestFirst("(10-5)% reduced Slowing Potency")).toBe("(5-10)% reduced Slowing Potency");
  expect(lowestFirst("Regenerate (1-1.5)% of Life")).toBe("Regenerate (1-1.5)% of Life");
  expect(lowestFirst("(9-10)% x")).toBe("(9-10)% x");
});

it("keeps the unique's own modifiers, their side, their local texts and those that can't be offered", () => {
  const mods = { A: mod("heart_unique_jewel_prefix", "(8-16)% increased Mana Cost [Efficiency]"), B: mod("heart_unique_jewel_suffix", "(10-5)% reduced [Slow|Slowing] Potency", 0), C: mod("amulet", "+1 x") };
  const fr = { mods: { A: { text: "(8-16)% d'Augmentation\nde l'Efficacité" } }, uniques: { 1: { id: "Heart of the Well", name: "Le Cœur du Puits" } } };
  expect(wellUniques(mods, { fr })["Heart of the Well"]).toEqual({
    base: "Diamond",
    names: { fr: "Le Cœur du Puits" },
    mods: [
      { id: "A", kind: "prefix", text: "(8-16)% increased Mana Cost Efficiency", local: { fr: "(8-16)% d'Augmentation de l'Efficacité" } },
      { id: "B", kind: "suffix", text: "(5-10)% reduced Slowing Potency", off: true, local: {} },
    ],
  });
  expect(() => wellUniques({ C: mods.C })).toThrow("Heart of the Well");
});
