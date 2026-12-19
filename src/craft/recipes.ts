// Ways of crafting a target, each as a policy the simulation can follow: which currency next, and
// when to give up on the item and start again with a new base. One run = one attempt (one base).

import { currencyById, type CurrencyId } from "../item/currency";
import type { ModData } from "../item/possible-mods";
import type { Rng } from "./rng";
import {
  apply,
  applyEssence,
  essenceMod,
  isGood,
  newItem,
  reachableByAdding,
  sideNeeds,
  targetMet,
  used,
  type PoolMod,
  type SimBase,
  type SimItem,
} from "./sim";
import type { CraftTarget } from "./target";

/** Materials spent, by English game name. */
export type Ledger = Map<string, number>;

/** Key of the base item in a ledger (not a game name). */
export const BASE_ITEM = "Base item";

/** A step shown to the user: an English template for t(), with its values. */
export interface Step {
  text: string;
  vars?: Record<string, string | number>;
}

export interface Recipe {
  id: string;
  name: string;
  /** Name values for t() (an essence's name…). */
  nameVars?: Record<string, string>;
  steps: Step[];
  /** One attempt from a new base: true when it ends with the target. */
  run(rng: Rng, ledger: Ledger): boolean;
}

/** Chaos Orbs spent on one item before starting again, in the Chaos recipe. */
export const CHAOS_CAP = 100;
/** Currencies used on one item at most, in the omen recipe. */
const OMEN_ACTIONS_CAP = 40;

const spend = (ledger: Ledger, name: string, n = 1) => ledger.set(name, (ledger.get(name) ?? 0) + n);
const nameOf = (id: CurrencyId) => currencyById(id).name;

/** Runs currencies on one item, counting what they cost. */
function crafter(base: SimBase, rng: Rng, ledger: Ledger) {
  const item: SimItem = newItem();
  spend(ledger, BASE_ITEM);
  return {
    item,
    use(id: CurrencyId, omens: string[] = []) {
      spend(ledger, nameOf(id));
      for (const o of omens) spend(ledger, o);
      apply(base, item, id, rng, omens);
    },
    essence(name: string, mod: PoolMod) {
      spend(ledger, name);
      applyEssence(item, mod);
    },
  };
}

/** Exalted Orbs until the target is met; false as soon as it can't be reached by adding. */
function exaltToTarget(base: SimBase, target: CraftTarget, c: ReturnType<typeof crafter>): boolean {
  for (;;) {
    if (targetMet(c.item, target)) return true;
    if (!reachableByAdding(base, c.item, target)) return false;
    if (used(c.item, "prefix") + used(c.item, "suffix") >= base.rareMax * 2) return false;
    c.use("exalted");
  }
}

const hasGood = (item: SimItem, target: CraftTarget) => target.wanted.length === 0 || item.mods.some((m) => isGood(m, target));

const startSteps = (target: CraftTarget): Step => ({
  text: "Get a Normal {base} of item level {level} or more.",
  vars: { base: target.baseName, level: target.itemLevel },
});

export function recipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes: Recipe[] = [];

  recipes.push({
    id: "magic-regal-exalt",
    name: "Transmute, Augment, Regal, then Exalts",
    steps: [
      startSteps(target),
      { text: "Use an Orb of Transmutation, then an Orb of Augmentation." },
      { text: "Keep the item only if it has a wanted modifier; otherwise start again with a new base." },
      { text: "Use a Regal Orb." },
      { text: "Use Exalted Orbs until the item is done. If a wanted modifier can no longer fit, start again." },
    ],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("transmute");
      c.use("aug");
      if (!hasGood(c.item, target)) return false;
      c.use("regal");
      return exaltToTarget(base, target, c);
    },
  });

  recipes.push({
    id: "alch-exalt",
    name: "Alchemy, then Exalts",
    steps: [
      startSteps(target),
      { text: "Use an Orb of Alchemy (4 random modifiers)." },
      { text: "Use Exalted Orbs until the item is done. If a wanted modifier can no longer fit, start again." },
    ],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      return exaltToTarget(base, target, c);
    },
  });

  recipes.push({
    id: "alch-chaos",
    name: "Alchemy, Exalts to fill, then Chaos spam",
    nameVars: {},
    steps: [
      startSteps(target),
      { text: "Use an Orb of Alchemy, then Exalted Orbs until every affix is taken." },
      { text: "Use Chaos Orbs (each replaces a random modifier) until the item is done, up to {cap}; then start again.", vars: { cap: CHAOS_CAP } },
    ],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      let chaos = 0;
      for (;;) {
        if (targetMet(c.item, target)) return true;
        if (used(c.item, "prefix") + used(c.item, "suffix") < base.rareMax * 2) {
          c.use("exalted");
          continue;
        }
        if (chaos++ >= CHAOS_CAP) return false;
        c.use("chaos");
      }
    },
  });

  // One recipe per essence that guarantees a wanted modifier at a good enough tier.
  const essenceNames = data.essences.filter((e) => ["lesser", "normal", "greater"].includes(e.tier)).map((e) => e.name);
  for (const name of essenceNames) {
    const mod = essenceMod(base, data, name);
    if (!mod || !target.wanted.some((w) => w.kind === mod.kind && w.type === mod.def.type && mod.tier <= w.minTier)) continue;
    recipes.push({
      id: `essence:${name}`,
      name: "{essence}, then Exalts",
      nameVars: { essence: name },
      steps: [
        startSteps(target),
        { text: "Use an Orb of Transmutation." },
        { text: "Use a {essence}: the item turns Rare with its guaranteed modifier.", vars: { essence: name } },
        { text: "Use Exalted Orbs until the item is done. If a wanted modifier can no longer fit, start again." },
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.essence(name, mod);
        return exaltToTarget(base, target, c);
      },
    });
  }

  recipes.push({
    id: "omens",
    name: "Exalts aimed with omens, Annulments to clean up",
    steps: [
      startSteps(target),
      { text: "Use an Orb of Transmutation and an Orb of Augmentation; keep the item only if it has a wanted modifier." },
      { text: "Use a Regal Orb." },
      { text: "When only prefixes are missing, use Exalted Orbs with an Omen of Sinistral Exaltation (only suffixes: Omen of Dextral Exaltation)." },
      { text: "When a side is full or holds a modifier that blocks a wanted one, use an Orb of Annulment with an Omen of Sinistral Annulment (prefixes) or Dextral Annulment (suffixes)." },
      { text: "Give up after {cap} currencies on the same item.", vars: { cap: OMEN_ACTIONS_CAP } },
    ],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("transmute");
      c.use("aug");
      if (!hasGood(c.item, target)) return false;
      c.use("regal");
      for (let n = 0; n < OMEN_ACTIONS_CAP; n++) {
        if (targetMet(c.item, target)) return true;
        const p = sideNeeds(base, c.item, target, "prefix");
        const s = sideNeeds(base, c.item, target, "suffix");
        if (!p.ok) c.use("annul", ["Omen of Sinistral Annulment"]);
        else if (!s.ok) c.use("annul", ["Omen of Dextral Annulment"]);
        else if (p.need > 0 && s.need === 0) c.use("exalted", ["Omen of Sinistral Exaltation"]);
        else if (s.need > 0 && p.need === 0) c.use("exalted", ["Omen of Dextral Exaltation"]);
        else c.use("exalted");
      }
      return targetMet(c.item, target);
    },
  });

  return recipes;
}
