// Ways of crafting a target, each as a policy the simulation can follow: which currency next, and
// when to give up on the item and start again with a new base. One run = one attempt (one base).

import type { CurrencyId, Grade } from "../item/currency";
import type { ModData } from "../item/possible-mods";
import type { Rng } from "./rng";
import {
  ABYSS_ESSENCE,
  ALTERED_COLLARBONE,
  abyssEssenceFits,
  apply,
  applyAbyssEssence,
  applyEmotion,
  applyEssence,
  applyPerfectEssence,
  ARTIFICER,
  ASTRID,
  cap,
  EMOTION_NAMES,
  emotionMods,
  isFull,
  socketAstrid,
  startSimItem,
  takesAugment,
  bloodmark,
  boneName,
  desecrate,
  essenceMod,
  forgemark,
  isGood,
  LORD_OMENS,
  allowed,
  materialName,
  missing,
  newItem,
  reachableByAdding,
  reforgeMaterial,
  satisfies,
  sideNeeds,
  targetMet,
  upgradeMarks,
  used,
  WELL_OPTIONS,
  type ForgeGrade,
  type PoolMod,
  type Side,
  type SimBase,
  type SimItem,
  type SimMod,
} from "./sim";
import type { CraftTarget, ModSource, WantedMod } from "./target";

/** Materials spent, by English game name. */
export type Ledger = Map<string, number>;

/** Key of the base item in a ledger (not a game name). */
export const BASE_ITEM = "Base item";
/** Key of the item you start from in a ledger (not a game name). */
export const START_ITEM = "Your item";

/** A text shown to the user: an English template for t(), with its values. */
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
  /** What the numbers assume where the game's weights are unknown (shown with the result). */
  assumption?: Step;
  /** Special modifiers (by source) it can give; a target wanting one only gets the recipes that handle it. */
  handles?: ModSource[];
  /** The essence or Emotion modifiers it adds: a wanted essence-only or Emotion-only modifier needs one of them. */
  adds?: PoolMod[];
  /** One attempt from a new base: true when it ends with the target. */
  run(rng: Rng, ledger: Ledger): boolean;
}

/** Chaos Orbs spent on one item before starting again, in the Chaos recipes. */
export const CHAOS_CAP = 100;
/** Currencies used on one item at most, in the omen recipes. */
const OMEN_ACTIONS_CAP = 40;

const UNKNOWN_WEIGHTS: Step = {
  text: "Desecrated and Bloodforged weights are unknown: every family is counted as equally likely, and the Well of Souls is assumed to offer {options} options.",
  vars: { options: WELL_OPTIONS },
};

const ALTERED_WEIGHTS: Step = {
  text: "Otherworldly weights are unknown: at the Well of Souls every family (regular or Otherworldly) is counted as equally likely, with {options} options offered. An Altered Collarbone is assumed to take Necromancy, Abyssal Echoes and Light omens like other bones, but no Abyssal lord's omen.",
  vars: { options: WELL_OPTIONS },
};

/** The bone for a wanted special modifier: the Altered Collarbone for an Otherworldly one, the usual bone otherwise. */
function boneOf(base: SimBase, want?: WantedMod): { bone: string | undefined; altered: boolean; assumption: Step } {
  const altered = want?.source === "otherworldly";
  return { bone: boneName(base, "preserved", altered), altered, assumption: altered ? ALTERED_WEIGHTS : UNKNOWN_WEIGHTS };
}

/** A wanted modifier a bone gives (Desecrated or Otherworldly). */
const boneWanted = (target: CraftTarget) => target.wanted.find((w) => w.source === "desecrated" || w.source === "otherworldly");

const BONE_SOURCES: ModSource[] = ["desecrated", "otherworldly"];

const ECHOES = "Omen of Abyssal Echoes";
/** Omen of Light loops (Annulment, then a new bone) on one item at most. */
export const LIGHT_CAP = 10;

const sideOmen = (side: Side, kind: "Exaltation" | "Annulment" | "Necromancy" | "Crystallisation") =>
  `Omen of ${side === "prefix" ? "Sinistral" : "Dextral"} ${kind}`;

/** "a Preserved Rib", "an Altered Collarbone": a bone with its article, for steps. */
const aOf = (name: string) => `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;

const spend = (ledger: Ledger, name: string, n = 1) => ledger.set(name, (ledger.get(name) ?? 0) + n);

/** Runs currencies on one item, counting what they cost. */
function crafter(base: SimBase, rng: Rng, ledger: Ledger, start?: SimItem) {
  const item: SimItem = start ? { ...start, mods: start.mods.map((m) => ({ ...m })) } : newItem();
  spend(ledger, start ? START_ITEM : BASE_ITEM);
  return {
    item,
    use(id: CurrencyId, omens: string[] = [], grade: Grade = "normal") {
      spend(ledger, materialName(id, grade));
      for (const o of omens) spend(ledger, o);
      apply(base, item, id, rng, omens, grade);
    },
    essence(name: string, mod: PoolMod) {
      spend(ledger, name);
      applyEssence(item, mod);
    },
    perfectEssence(name: string, mod: PoolMod, omens: string[]) {
      spend(ledger, name);
      for (const o of omens) spend(ledger, o);
      return applyPerfectEssence(base, item, mod, rng, omens);
    },
    astrid(data: ModData) {
      spend(ledger, ARTIFICER);
      spend(ledger, ASTRID);
      socketAstrid(base, data, item);
    },
    emotion(name: string, mods: PoolMod[]) {
      spend(ledger, name);
      return applyEmotion(base, item, mods, rng);
    },
    abyssEssence(omens: string[]) {
      spend(ledger, ABYSS_ESSENCE);
      for (const o of omens) spend(ledger, o);
      return applyAbyssEssence(item, rng, omens);
    },
    forge(marked: SimMod[], grade: ForgeGrade, material: string) {
      spend(ledger, material, marked.length);
      forgemark(base, item, marked, grade, rng);
    },
    upgrade(marked: SimMod[], material: string) {
      spend(ledger, material, marked.length);
      upgradeMarks(base, item, marked);
    },
    bloodmark(suffix: SimMod, material: string) {
      spend(ledger, material);
      bloodmark(base, item, suffix, rng);
    },
    desecrate(side: Side, bone: string, omens: string[], choose: (options: PoolMod[]) => PoolMod | null, echoes = false) {
      spend(ledger, bone);
      for (const o of [...omens, ...(echoes ? [ECHOES] : [])]) spend(ledger, o);
      desecrate(base, item, side, rng, choose, omens, "preserved", echoes, bone === ALTERED_COLLARBONE);
    },
  };
}
type Crafter = ReturnType<typeof crafter>;

const affixCount = (item: SimItem) => used(item, "prefix") + used(item, "suffix");

/**
 * Exalted Orbs (of a grade) until `done`; false as soon as the target can't be reached by adding.
 * Missing mods only one side still needs are aimed there with a Sinistral/Dextral Exaltation omen
 * when `aim` is on.
 */
function exaltUntil(base: SimBase, target: CraftTarget, c: Crafter, done: () => boolean, grade: Grade = "normal", aim = false): boolean {
  for (;;) {
    if (done()) return true;
    if (!reachableByAdding(base, c.item, target)) return false;
    if (isFull(base, c.item)) return false;
    const regular = missing(c.item, target).filter((w) => !w.source);
    const p = regular.some((w) => w.kind === "prefix");
    const s = regular.some((w) => w.kind === "suffix");
    if (aim && p && !s) c.use("exalted", ["Omen of Sinistral Exaltation"], grade);
    else if (aim && s && !p) c.use("exalted", ["Omen of Dextral Exaltation"], grade);
    else c.use("exalted", [], grade);
  }
}

const exaltToTarget = (base: SimBase, target: CraftTarget, c: Crafter, grade: Grade = "normal") =>
  exaltUntil(base, target, c, () => targetMet(c.item, target), grade);

/** Exalted Orbs until every affix is taken (or the target is met first). */
function fill(base: SimBase, target: CraftTarget, c: Crafter): void {
  while (!targetMet(c.item, target) && !isFull(base, c.item)) c.use("exalted");
}

const hasGood = (item: SimItem, target: CraftTarget) => target.wanted.length === 0 || item.mods.some((m) => isGood(m, target));

const startStep = (target: CraftTarget): Step => ({
  text: "Get a Normal {base} of item level {level} or more.",
  vars: { base: target.baseName, level: target.itemLevel },
});
const EXALT_STEP: Step = { text: "Use {exalted} until the item is done. If a wanted modifier can no longer fit, start again." };

/**
 * Sinistral/Dextral Annulment on the side that can't take its missing mods; Exalts (aimed) otherwise.
 * With `last`, stops when only that one is missing (room is kept for it, it is left to a bone).
 */
function omenLoop(base: SimBase, target: CraftTarget, c: Crafter, grade: Grade, last?: WantedMod, combined = false): boolean {
  const done = () => missing(c.item, target).every((w) => w === last);
  const aim = (side: Side) => missing(c.item, target).filter((w) => w !== last && w.kind === side).length;
  const room = (side: Side) => cap(base, c.item, side) - used(c.item, side);
  const lines = (side: Side) => c.item.mods.filter((m) => m.mod.kind === side && !m.fractured);
  // Combined omens: Greater Annulment when the side holds two unwanted lines and no wanted one; Greater
  // Exaltation when the side still needs two and has room for them.
  const annul = (side: Side) => {
    const two = combined && lines(side).filter((m) => !isGood(m, target)).length >= 2 && !lines(side).some((m) => isGood(m, target));
    c.use("annul", [sideOmen(side, "Annulment"), ...(two ? ["Omen of Greater Annulment"] : [])]);
  };
  const exalt = (side: Side) => {
    const two = combined && aim(side) >= 2 && room(side) >= 2;
    c.use("exalted", [sideOmen(side, "Exaltation"), ...(two ? ["Omen of Greater Exaltation"] : [])], grade);
  };
  for (let n = 0; n < OMEN_ACTIONS_CAP; n++) {
    if (done()) return true;
    const p = sideNeeds(base, c.item, target, "prefix");
    const s = sideNeeds(base, c.item, target, "suffix");
    if (!p.ok) annul("prefix");
    else if (!s.ok) annul("suffix");
    else if (aim("prefix") > 0 && aim("suffix") === 0) exalt("prefix");
    else if (aim("suffix") > 0 && aim("prefix") === 0) exalt("suffix");
    else c.use("exalted", [], grade);
  }
  return done();
}

/** Steps for the combined omens of omenLoop. */
const COMBINED_STEPS: Step[] = [
  { text: "When one side still needs two or more wanted modifiers and has room for them, add an Omen of Greater Exaltation to that side's Sinistral/Dextral Exaltation omen: the Exalted Orb adds two modifiers there." },
  { text: "When a side to clean holds two or more unwanted modifiers and no wanted one, add an Omen of Greater Annulment to that side's Sinistral/Dextral Annulment omen: two go at once." },
];

/** Combined omens can help: a side still needs two wanted modifiers, or holds two unwanted ones (`item`). */
function combinedHelps(target: CraftTarget, item?: SimItem): boolean {
  const left = item ? missing(item, target) : target.wanted;
  return (["prefix", "suffix"] as Side[]).some(
    (side) =>
      left.filter((w) => !w.source && w.kind === side).length >= 2 ||
      (!!item && item.mods.filter((m) => m.mod.kind === side && !m.fractured && !isGood(m, target)).length >= 2),
  );
}

/**
 * Chaos Orb with an Omen of Whittling (the lowest level modifier goes), aimed with Sinistral/Dextral
 * Erasure when the wanted modifiers still missing are all on one side.
 */
function aimedChaos(c: Crafter, target: CraftTarget): void {
  const sides = new Set(missing(c.item, target).map((w) => w.kind));
  const side = sides.size === 1 ? [...sides][0] : undefined;
  const aimed = side && c.item.mods.some((m) => m.mod.kind === side && !m.fractured);
  c.use("chaos", ["Omen of Whittling", ...(aimed ? [side === "prefix" ? "Omen of Sinistral Erasure" : "Omen of Dextral Erasure"] : [])]);
}

type ChaosKind = "plain" | "whittling" | "aimed";
const CHAOS_KINDS: ChaosKind[] = ["plain", "whittling", "aimed"];
const chaosStep = (kind: ChaosKind, then: string): Step =>
  kind === "aimed"
    ? { text: `Use Chaos Orbs with an Omen of Whittling (the lowest level modifier goes) and, when the missing modifiers are all on one side, that side's Omen of Sinistral/Dextral Erasure, until the item is done, up to {cap}${then}.`, vars: { cap: CHAOS_CAP } }
    : kind === "whittling"
      ? { text: `Use Chaos Orbs with an Omen of Whittling (each removes the lowest level modifier and adds a random one) until the item is done, up to {cap}${then}.`, vars: { cap: CHAOS_CAP } }
      : { text: `Use Chaos Orbs (each replaces a random modifier) until the item is done, up to {cap}${then}.`, vars: { cap: CHAOS_CAP } };
const chaosOnce = (c: Crafter, target: CraftTarget, kind: ChaosKind) =>
  kind === "aimed" ? aimedChaos(c, target) : c.use("chaos", kind === "whittling" ? ["Omen of Whittling"] : []);

const GRADES: { grade: Grade; label: string }[] = [
  { grade: "normal", label: "" },
  { grade: "greater", label: "Greater" },
  { grade: "perfect", label: "Perfect" },
];

/** The orbs of one grade, by name, for steps. */
const orbVars = (grade: Grade) => ({
  transmute: materialName("transmute", grade),
  aug: materialName("aug", grade),
  regal: materialName("regal", grade),
  exalted: materialName("exalted", grade),
});

function regularRecipes(target: CraftTarget, base: SimBase): Recipe[] {
  const recipes: Recipe[] = [];

  for (const { grade, label } of GRADES) {
    // Greater/Perfect orbs add nothing when no modifier here is of their minimum level (jewels…).
    const minLevel = allowed(base, newItem(), "transmute", [], grade)?.minLevel ?? 0;
    if (!base.pool.some((m) => !m.source && m.weight && m.def.level >= minLevel)) continue;
    const vars = orbVars(grade);
    const gradeNote: Step[] = grade === "normal" ? [] : [{ text: "{grade} orbs only add modifiers of level {level} or more: fewer low tiers.", vars: { grade: label, level: grade === "greater" ? "35-44" : "50-70" } }];
    recipes.push({
      id: `magic-regal-exalt:${grade}`,
      name: grade === "normal" ? "Transmute, Augment, Regal, then Exalts" : "{grade} orbs: Transmute, Augment, Regal, then Exalts",
      nameVars: grade === "normal" ? undefined : { grade: label },
      steps: [
        startStep(target),
        { text: "Use {transmute}, then {aug}.", vars },
        { text: "Keep the item only if it has a wanted modifier; otherwise start again with a new base." },
        { text: "Use {regal}.", vars },
        { ...EXALT_STEP, vars },
        ...gradeNote,
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute", [], grade);
        c.use("aug", [], grade);
        if (!hasGood(c.item, target)) return false;
        c.use("regal", [], grade);
        return exaltToTarget(base, target, c, grade);
      },
    });
    recipes.push({
      id: `omens:${grade}`,
      name: grade === "normal" ? "Exalts aimed with omens, Annulments to clean up" : "{grade} Exalts aimed with omens, Annulments to clean up",
      nameVars: grade === "normal" ? undefined : { grade: label },
      steps: [
        startStep(target),
        { text: "Use {transmute} and {aug}; keep the item only if it has a wanted modifier.", vars },
        { text: "Use {regal}.", vars },
        { text: "When only prefixes are missing, use {exalted} with an Omen of Sinistral Exaltation (only suffixes: Omen of Dextral Exaltation).", vars },
        { text: "When a side is full or holds a modifier that blocks a wanted one, use an Orb of Annulment with an Omen of Sinistral Annulment (prefixes) or Dextral Annulment (suffixes)." },
        { text: "Give up after {cap} currencies on the same item.", vars: { cap: OMEN_ACTIONS_CAP } },
        ...gradeNote,
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute", [], grade);
        c.use("aug", [], grade);
        if (!hasGood(c.item, target)) return false;
        c.use("regal", [], grade);
        return omenLoop(base, target, c, grade);
      },
    });
  }

  if (combinedHelps(target)) {
    recipes.push({
      id: "omens-combined",
      name: "Exalts and Annulments with combined omens (Greater + Sinistral/Dextral)",
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation and an Orb of Augmentation; keep the item only if it has a wanted modifier. Then a Regal Orb." },
        { text: "When only prefixes are missing, use Exalted Orbs with an Omen of Sinistral Exaltation (only suffixes: Omen of Dextral Exaltation)." },
        { text: "When a side is full or holds a modifier that blocks a wanted one, use an Orb of Annulment with an Omen of Sinistral Annulment (prefixes) or Dextral Annulment (suffixes)." },
        ...COMBINED_STEPS,
        { text: "Give up after {cap} currencies on the same item.", vars: { cap: OMEN_ACTIONS_CAP } },
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.use("aug");
        if (!hasGood(c.item, target)) return false;
        c.use("regal");
        return omenLoop(base, target, c, "normal", undefined, true);
      },
    });
  }

  recipes.push({
    id: "alch-exalt",
    name: "Alchemy, then Exalts",
    steps: [startStep(target), { text: "Use an Orb of Alchemy (4 random modifiers)." }, { ...EXALT_STEP, vars: orbVars("normal") }],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      return exaltToTarget(base, target, c);
    },
  });

  for (const kind of CHAOS_KINDS) {
    recipes.push({
      id: { plain: "alch-chaos", whittling: "alch-chaos-whittling", aimed: "alch-chaos-aimed" }[kind],
      name: {
        plain: "Alchemy, Exalts to fill, then Chaos spam",
        whittling: "Alchemy, Exalts to fill, then Chaos with Omen of Whittling",
        aimed: "Alchemy, Exalts to fill, then Chaos with Whittling and Erasure omens",
      }[kind],
      steps: [startStep(target), { text: "Use an Orb of Alchemy, then Exalted Orbs until every affix is taken." }, chaosStep(kind, "; then start again")],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        fill(base, target, c);
        for (let chaos = 0; !targetMet(c.item, target); chaos++) {
          if (chaos >= CHAOS_CAP) return false;
          chaosOnce(c, target, kind);
        }
        return true;
      },
    });
  }

  // Conquerors of Wraeclast: Forgemarks on the unwanted modifiers, then the Reforging Bench.
  for (const { grade, label } of GRADES as { grade: ForgeGrade; label: string }[]) {
    const material = reforgeMaterial(base, grade);
    if (!material) continue;
    recipes.push({
      id: `forgemark:${grade}`,
      name: "Alchemy, Exalts to fill, then Forgemarks ({material})",
      nameVars: { material },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs until every affix is taken." },
        { text: "Mark every unwanted modifier with {material} (one each), then reforge at the Reforging Bench.", vars: { material } },
        { text: "Each mark becomes a random Fractured modifier of the same kind (a prefix stays a prefix). If the item isn't done, start again: Fractured items can't be marked again." },
        ...(grade === "normal" ? [] : [{ text: "{grade} Forgemarks only give modifiers of level {level} or more.", vars: { grade: label, level: grade === "greater" ? 35 : 50 } }]),
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        fill(base, target, c);
        if (targetMet(c.item, target)) return true;
        const marked = c.item.mods.filter((m) => !isGood(m, target));
        c.forge(marked, grade, material);
        return targetMet(c.item, target);
      },
    });
  }

  // Upgrading Forgemarks: items of level 35 or less, one tier up on the marked modifiers.
  const upgrading = target.itemLevel <= 35 ? reforgeMaterial(base, "upgrading") : undefined;
  if (upgrading) {
    const relaxed: CraftTarget = { ...target, wanted: target.wanted.map((w) => ({ ...w, minTier: w.minTier + 1 })) };
    recipes.push({
      id: "upgrading",
      name: "Alchemy and Exalts one tier short, then Upgrading marks ({material})",
      nameVars: { material: upgrading },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs until every wanted modifier is there, one tier below the wanted one at worst." },
        { text: "Mark each modifier one tier short with {material} (one each) and reforge: it goes up one tier, Fractured.", vars: { material: upgrading } },
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        if (!exaltUntil(base, relaxed, c, () => targetMet(c.item, relaxed))) return false;
        const short = c.item.mods.filter((m) => isGood(m, relaxed) && !isGood(m, target));
        if (short.length) c.upgrade(short, upgrading);
        return targetMet(c.item, target);
      },
    });
  }

  // Fracturing Orb: lock a wanted modifier in, then clean up around it.
  recipes.push({
    id: "fracture",
    name: "Fracture a wanted modifier, then omens and Annulments",
    steps: [
      startStep(target),
      { text: "Use an Orb of Transmutation and an Orb of Augmentation; keep the item only if it has a wanted modifier." },
      { text: "Use a Regal Orb, then Exalted Orbs until the item has 4 modifiers." },
      { text: "Use a Fracturing Orb. If it fractures an unwanted modifier, start again." },
      { text: "Finish with Exalted Orbs aimed with Sinistral/Dextral Exaltation omens, and Orbs of Annulment with Sinistral/Dextral Annulment omens to remove what's in the way (the Fractured modifier stays)." },
    ],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("transmute");
      c.use("aug");
      if (!hasGood(c.item, target)) return false;
      c.use("regal");
      if (!exaltUntil(base, target, c, () => targetMet(c.item, target) || affixCount(c.item) >= 4)) return false;
      if (targetMet(c.item, target)) return true;
      c.use("fracture");
      if (!c.item.mods.some((m) => m.fractured && isGood(m, target))) return false;
      return omenLoop(base, target, c, "normal");
    },
  });

  return recipes;
}

const MAGIC_TIERS = ["lesser", "normal", "greater"];

/** One recipe per Lesser to Greater essence that guarantees a wanted modifier at a good enough tier. */
function essenceRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes: Recipe[] = [];
  for (const e of data.essences.filter((x) => MAGIC_TIERS.includes(x.tier))) {
    const mod = essenceMod(base, data, e.name);
    if (!mod || !target.wanted.some((w) => satisfies(mod, w))) continue;
    recipes.push({
      id: `essence:${e.name}`,
      name: "{essence}, then Exalts",
      nameVars: { essence: e.name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation." },
        { text: "Use a {essence}: the item turns Rare with its guaranteed modifier.", vars: { essence: e.name } },
        { ...EXALT_STEP, vars: orbVars("normal") },
      ],
      handles: ["essence"],
      adds: [mod],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.essence(e.name, mod);
        return exaltToTarget(base, target, c);
      },
    });
  }
  return recipes;
}

/**
 * Alchemy and Exalts for the regular modifiers, then a Bloodmark for a wanted Bloodforged suffix
 * and an Abyssal bone for the last one (a wanted Desecrated modifier, or the last regular one).
 */
function finishRecipe(target: CraftTarget, base: SimBase): Recipe | undefined {
  const abyssal = boneWanted(target);
  const blood = target.wanted.find((w) => w.source === "bloodforged");
  const { bone, altered, assumption } = boneOf(base, abyssal);
  if ((abyssal || !blood) && !bone) return undefined; // can't be desecrated
  const bloodMaterial = blood ? reforgeMaterial(base, "bloodmark") : undefined;
  if (blood && !bloodMaterial) return undefined;
  const lordOmen = abyssal ? lordOmenFor(base, abyssal) : undefined;
  const desecrating = !!bone && (abyssal || !blood);

  const steps: Step[] = [startStep(target), { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) for the regular wanted modifiers, keeping room for the rest." }];
  if (blood) steps.push({ text: "Mark an unwanted suffix with {material} and reforge: it becomes a random Bloodforged suffix, Fractured. Start again if it isn't the wanted one.", vars: { material: bloodMaterial! } });
  if (desecrating) {
    steps.push({
      text: abyssal ? "Use {aBone} on the side of the wanted Desecrated modifier (Omen of Sinistral/Dextral Necromancy to aim it)." : "Use {aBone} for the last missing modifier (Omen of Sinistral/Dextral Necromancy to aim it).",
      vars: { aBone: aOf(bone!) },
    });
    if (lordOmen) steps.push({ text: "Add an {omen}: the Desecrated modifier is one of that Abyssal lord's.", vars: { omen: lordOmen } });
    if (altered) steps.push(ALTERED_STEP);
    steps.push({ text: "Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again." });
  }

  return {
    id: "finish",
    name: abyssal || !blood ? (blood ? "Exalts, a Bloodmark, then an Abyssal bone" : "Exalts, then an Abyssal bone to finish") : "Exalts, then a Bloodmark to finish",
    steps,
    assumption,
    handles: ["desecrated", "otherworldly", "bloodforged"],
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      // The regular wanted modifiers; without special ones, all but the last (left to the Well of Souls).
      const regularDone = () => {
        const left = missing(c.item, target);
        const regular = left.filter((w) => !w.source);
        return abyssal || blood ? regular.length === 0 : left.length <= 1;
      };
      if (!exaltUntil(base, target, c, regularDone, "normal", true)) return false;
      if (targetMet(c.item, target)) return true;
      if (blood && bloodMaterial) {
        let junk = c.item.mods.find((m) => m.mod.kind === "suffix" && !isGood(m, target));
        if (!junk) {
          if (used(c.item, "suffix") >= cap(base, c.item, "suffix")) return false;
          c.use("exalted", ["Omen of Dextral Exaltation"]);
          junk = c.item.mods.find((m) => m.mod.kind === "suffix" && !isGood(m, target));
          if (!junk) return false;
        }
        c.bloodmark(junk, bloodMaterial);
        if (!c.item.mods.some((m) => m.mod.source === "bloodforged" && isGood(m, target))) return false;
      }
      if (!desecrating) return targetMet(c.item, target);
      const last = missing(c.item, target);
      if (last.length !== 1) return false;
      const want = last[0];
      const other: Side = want.kind === "prefix" ? "suffix" : "prefix";
      const omens = [
        ...(used(c.item, other) < cap(base, c.item, other) ? [want.kind === "prefix" ? "Omen of Sinistral Necromancy" : "Omen of Dextral Necromancy"] : []),
        ...(lordOmen && want === abyssal ? [lordOmen] : []),
      ];
      c.desecrate(want.kind, bone!, omens, (options) => options.find((o) => satisfies(o, want)) ?? null);
      return targetMet(c.item, target);
    },
  };
}

/** Exalts (aimed) until one wanted modifier is left, then Exalts until every affix is taken. */
function buildFull(base: SimBase, target: CraftTarget, c: Crafter): boolean {
  c.use("alch");
  if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
  fill(base, target, c);
  return true;
}

/** The single wanted modifier still missing, when its side holds an unwanted line to replace. */
function lastOnJunk(target: CraftTarget, item: SimItem): WantedMod | undefined {
  const left = missing(item, target);
  if (left.length !== 1) return undefined;
  const want = left[0];
  return item.mods.some((m) => m.mod.kind === want.kind && !m.fractured && !isGood(m, target)) ? want : undefined;
}

const ALTERED_STEP: Step = { text: "The Altered Collarbone can offer Otherworldly modifiers at the Well of Souls." };

const pickWanted = (want: WantedMod) => (options: PoolMod[]) => options.find((o) => satisfies(o, want)) ?? null;

/**
 * Abyss tricks: Essence of the Abyss with a Crystallisation omen (the Mark of the Abyssal Lord takes a
 * line of the chosen side, and the next bone lands on it), a bone on a full item aimed with a Necromancy
 * omen, and the Omen of Light loop (Annulment removes only the Desecrated modifier, then a new bone).
 */
function abyssRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const { bone, altered, assumption } = boneOf(base, boneWanted(target));
  if (!bone) return [];
  const alteredSteps = altered ? [ALTERED_STEP] : [];
  const recipes: Recipe[] = [];
  const buildSteps: Step[] = [
    startStep(target),
    { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until one wanted modifier is left, then Exalted Orbs until every affix is taken." },
  ];

  if (abyssEssenceFits(base, data)) {
    recipes.push({
      id: "abyss-essence",
      name: "Exalts to fill, then Essence of the Abyss and a bone on the bad line",
      steps: [
        ...buildSteps,
        { text: "On the side of the missing modifier, use an Omen of Sinistral Crystallisation (prefix) or Dextral Crystallisation (suffix), then an Essence of the Abyss: a random line of that side becomes Mark of the Abyssal Lord. If it took a wanted line, start again." },
        { text: "Use {aBone}: it replaces exactly the Mark (no omens work on this bone). Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again.", vars: { aBone: aOf(bone) } },
        { text: "The item can't already have a crafted modifier (an essence's): start with Alchemy, not a Greater Essence." },
        ...alteredSteps,
      ],
      assumption,
      handles: BONE_SOURCES,
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        if (!buildFull(base, target, c)) return false;
        if (targetMet(c.item, target)) return true;
        const want = lastOnJunk(target, c.item);
        if (!want) return false;
        c.abyssEssence([sideOmen(want.kind, "Crystallisation")]);
        if (missing(c.item, target).length !== 1) return false;
        c.desecrate(want.kind, bone, [], pickWanted(want));
        return targetMet(c.item, target);
      },
    });
  }

  recipes.push({
    id: "abyss-full",
    name: "Exalts to fill, then a bone aimed at the bad line with a Necromancy omen",
    steps: [
      ...buildSteps,
      { text: "Use {aBone} with an Omen of Sinistral Necromancy (prefix) or Dextral Necromancy (suffix) on the side of the missing modifier: on a full item it replaces a random line of that side. If it took a wanted line, start again.", vars: { aBone: aOf(bone) } },
      { text: "Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again." },
      ...alteredSteps,
    ],
    assumption,
    handles: BONE_SOURCES,
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      if (!buildFull(base, target, c)) return false;
      if (targetMet(c.item, target)) return true;
      const want = lastOnJunk(target, c.item);
      if (!want) return false;
      const lordOmen = want.source === "desecrated" ? lordOmenFor(base, want) : undefined;
      c.desecrate(want.kind, bone, [sideOmen(want.kind, "Necromancy"), ...(lordOmen ? [lordOmen] : [])], pickWanted(want));
      return targetMet(c.item, target);
    },
  });

  recipes.push({
    id: "abyss-light",
    name: "Exalts, then a bone with Abyssal Echoes, retried with Omen of Light",
    steps: [
      startStep(target),
      { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until one wanted modifier is left, with room on its side." },
      { text: "Use {aBone} on that side (Omen of Sinistral/Dextral Necromancy to aim it, and the Abyssal lord's omen for a lord's modifier) with an Omen of Abyssal Echoes: if the Well of Souls offers nothing wanted, reroll the options once.", vars: { aBone: aOf(bone) } },
      { text: "Still not it: use an Orb of Annulment with an Omen of Light (it removes only the Desecrated modifier) and use a new bone. Up to {cap} times, then start again.", vars: { cap: LIGHT_CAP } },
      ...alteredSteps,
    ],
    assumption,
    handles: BONE_SOURCES,
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
      return lightLoop(base, target, c, bone);
    },
  });

  return recipes;
}

/**
 * The last missing modifier from a bone, with the Omen of Abyssal Echoes, retried with an Orb of
 * Annulment and an Omen of Light (only the Desecrated modifier goes) up to LIGHT_CAP times. Its side
 * needs room. Uses `bone`, or the bone for that modifier when not given.
 */
function lightLoop(base: SimBase, target: CraftTarget, c: Crafter, bone?: string): boolean {
  if (targetMet(c.item, target)) return true;
  // An unwanted Desecrated modifier already there (an item you start from): the Omen of Light removes it first.
  if (c.item.mods.some((m) => m.desecrated && !m.fractured && !isGood(m, target))) c.use("annul", ["Omen of Light"]);
  const left = missing(c.item, target);
  if (left.length !== 1) return false;
  const want = left[0];
  const name = bone ?? boneOf(base, want).bone;
  if (!name || used(c.item, want.kind) >= cap(base, c.item, want.kind)) return false;
  const other: Side = want.kind === "prefix" ? "suffix" : "prefix";
  const lordOmen = want.source === "desecrated" ? lordOmenFor(base, want) : undefined;
  const omens = [...(used(c.item, other) < cap(base, c.item, other) ? [sideOmen(want.kind, "Necromancy")] : []), ...(lordOmen ? [lordOmen] : [])];
  for (let n = 0; ; n++) {
    c.desecrate(want.kind, name, omens, pickWanted(want), true);
    if (targetMet(c.item, target)) return true;
    if (n >= LIGHT_CAP) return false;
    c.use("annul", ["Omen of Light"]);
  }
}

/** An unwanted line on `side` to replace: there already, or added with an aimed Exalted Orb. False when the side fills up first. */
function junkOn(base: SimBase, target: CraftTarget, c: Crafter, side: Side): boolean {
  const junk = () => c.item.mods.some((m) => m.mod.kind === side && !m.fractured && !m.crafted && !isGood(m, target));
  while (!junk()) {
    if (used(c.item, side) >= cap(base, c.item, side) || targetMet(c.item, target)) return false;
    c.use("exalted", [sideOmen(side, "Exaltation")]);
  }
  return true;
}

const conflicts = (item: SimItem, mod: PoolMod) => item.mods.some((m) => m.mod.def.groups.some((g) => mod.def.groups.includes(g)));

/**
 * Astrid's Creativity: a Greater essence makes the item Rare with one wanted modifier, the rune allows a
 * second crafted modifier, and a Perfect or Corrupted essence adds another wanted one at the end.
 */
function astridRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  if (!takesAugment(base, data)) return [];
  const greater = data.essences
    .filter((e) => MAGIC_TIERS.includes(e.tier))
    .map((e) => ({ name: e.name, mod: essenceMod(base, data, e.name) }))
    .filter((e): e is { name: string; mod: PoolMod } => !!e.mod);
  const recipes: Recipe[] = [];
  for (const e of data.essences.filter((x) => x.tier === "perfect" || x.tier === "corrupted")) {
    const mod = essenceMod(base, data, e.name);
    const late = mod && target.wanted.find((w) => satisfies(mod, w));
    if (!mod || !late) continue;
    // The best Greater-or-lower essence for another wanted modifier (a different group).
    const first = greater.find((g) => target.wanted.some((w) => w !== late && satisfies(g.mod, w)) && !g.mod.def.groups.some((x) => mod.def.groups.includes(x)));
    if (!first) continue;
    const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== late) };
    const omen = sideOmen(mod.kind, "Crystallisation");
    recipes.push({
      id: `astrid:${first.name}:${e.name}`,
      name: "{first}, Astrid's Creativity, then {last}",
      nameVars: { first: first.name, last: e.name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation, then a {first}: the item turns Rare with its guaranteed (crafted) modifier.", vars: { first: first.name } },
        { text: "Add an augment socket with an Artificer's Orb and socket Astrid's Creativity: the item can have a second crafted modifier." },
        { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there, keeping an unwanted {side}.", vars: { side: mod.kind } },
        { text: "Use an {omen}, then a {last}: it removes a random {side} and adds its guaranteed modifier. If it took a wanted line, start again.", vars: { omen, last: e.name, side: mod.kind } },
      ],
      handles: ["essence"],
      adds: [first.mod, mod],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.essence(first.name, first.mod);
        c.astrid(data);
        if (!exaltUntil(base, rest, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (targetMet(c.item, target)) return true;
        if (!junkOn(base, target, c, mod.kind) || conflicts(c.item, mod)) return targetMet(c.item, target);
        c.perfectEssence(e.name, mod, [omen]);
        return targetMet(c.item, target);
      },
    });
  }
  return recipes;
}

const SIDED_EMOTION: Step = {
  text: "Jewel modifier weights are unknown: every modifier is counted as equally likely. An Emotion with a prefix and a suffix version is assumed to add the one of the side it removed a modifier from.",
};

/**
 * Potent Liquid Contempt first (a jewel with three modifiers; it replaces one, and the one more modifier
 * it allows is on the other side), then Exalts aimed with omens and Annulments.
 */
function contemptRecipe(target: CraftTarget, base: SimBase, name: string, mods: PoolMod[], wanted: WantedMod): Recipe {
  const mod = mods.find((m) => satisfies(m, wanted))!;
  return {
    id: `emotion:${name}`,
    name: "{emotion} first, then omens and Annulments",
    nameVars: { emotion: name },
    steps: [
      startStep(target),
      { text: "Use an Orb of Transmutation, an Orb of Augmentation and a Regal Orb." },
      { text: "Use a {emotion}: it replaces a random modifier with a Fractured \"{text}\". If it lands on the other side, start again.", vars: { emotion: name, text: mod.def.text } },
      { text: "Finish with Exalted Orbs aimed with Sinistral/Dextral Exaltation omens, and Orbs of Annulment with Sinistral/Dextral Annulment omens to remove what's in the way." },
    ],
    assumption: SIDED_EMOTION,
    handles: ["emotion"],
    adds: mods,
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("transmute");
      c.use("aug");
      c.use("regal");
      c.emotion(name, mods);
      if (!c.item.mods.some((m) => m.mod === mod)) return false;
      return omenLoop(base, target, c, "normal");
    },
  };
}

/** Jewels: one recipe per Liquid Emotion that adds a wanted modifier (it replaces a random line). */
function emotionRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes: Recipe[] = [];
  for (const name of EMOTION_NAMES) {
    const mods = emotionMods(base, data, name);
    const wanted = target.wanted.find((w) => mods.some((m) => satisfies(m, w)));
    if (!wanted) continue;
    const mod = mods.find((m) => satisfies(m, wanted))!;
    if (mod.allows) {
      recipes.push(contemptRecipe(target, base, name, mods, wanted));
      continue;
    }
    const sided = mods.some((m) => m.kind !== mod.kind);
    const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== wanted) };
    recipes.push({
      id: `emotion:${name}`,
      name: "Regal and Exalts, then {emotion}",
      nameVars: { emotion: name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation, an Orb of Augmentation and a Regal Orb, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there, keeping an unwanted {side}.", vars: { side: mod.kind } },
        { text: "Use a {emotion}: it removes a random modifier and adds its own. If it took a wanted line, start again.", vars: { emotion: name } },
        ...(mods.length > 1 && !sided ? [{ text: "On a Diamond the Emotion adds one of its {n} modifiers (assumed at random).", vars: { n: mods.length } }] : []),
      ],
      ...(sided ? { assumption: SIDED_EMOTION } : {}),
      handles: ["emotion"],
      adds: mods,
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.use("aug");
        c.use("regal");
        if (!exaltUntil(base, rest, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (targetMet(c.item, target)) return true;
        if (!junkOn(base, target, c, mod.kind) || conflicts(c.item, mod)) return targetMet(c.item, target);
        c.emotion(name, mods);
        return targetMet(c.item, target);
      },
    });
  }
  return recipes;
}

/**
 * Forgemarks for a target with a wanted Desecrated modifier: the bone first (Omen of Light loop), then
 * Exalts to fill, then every unwanted line marked and reforged (the Desecrated one stays).
 */
function forgemarkAbyssRecipes(target: CraftTarget, base: SimBase): Recipe[] {
  const abyssal = boneWanted(target);
  const { bone, altered, assumption } = boneOf(base, abyssal);
  if (!abyssal || !bone || target.wanted.some((w) => w.source === "bloodforged")) return [];
  const lordOmen = lordOmenFor(base, abyssal);
  const recipes: Recipe[] = [];
  for (const { grade, label } of GRADES as { grade: ForgeGrade; label: string }[]) {
    const material = reforgeMaterial(base, grade);
    if (!material) continue;
    recipes.push({
      id: `forgemark-abyss:${grade}`,
      name: "Alchemy, a bone for the Desecrated modifier, then Forgemarks ({material})",
      nameVars: { material },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy. If the Desecrated modifier's side is full, use an Orb of Annulment with an Omen of Sinistral/Dextral Annulment on it." },
        { text: "Use {aBone} on that side (Omen of Sinistral/Dextral Necromancy to aim it, and the Abyssal lord's omen for a lord's modifier). If the Well of Souls doesn't offer it, use an Orb of Annulment with an Omen of Light and a new bone, up to {cap} times.", vars: { aBone: aOf(bone), cap: LIGHT_CAP } },
        { text: "Use Exalted Orbs until every affix is taken." },
        { text: "Mark every unwanted modifier with {material} (one each, not the Desecrated one), then reforge: each becomes a random Fractured modifier of the same kind.", vars: { material } },
        ...(grade === "normal" ? [] : [{ text: "{grade} Forgemarks only give modifiers of level {level} or more.", vars: { grade: label, level: grade === "greater" ? 35 : 50 } }]),
        ...(altered ? [ALTERED_STEP] : []),
      ],
      assumption,
      handles: BONE_SOURCES,
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        if (used(c.item, abyssal.kind) >= cap(base, c.item, abyssal.kind)) c.use("annul", [sideOmen(abyssal.kind, "Annulment")]);
        const other: Side = abyssal.kind === "prefix" ? "suffix" : "prefix";
        const omens = [...(used(c.item, other) < cap(base, c.item, other) ? [sideOmen(abyssal.kind, "Necromancy")] : []), ...(lordOmen ? [lordOmen] : [])];
        const hit = () => c.item.mods.some((m) => m.desecrated && isGood(m, target));
        for (let n = 0; !hit(); n++) {
          if (n > 0) {
            if (n > LIGHT_CAP) return false;
            c.use("annul", ["Omen of Light"]);
          }
          c.desecrate(abyssal.kind, bone, omens, pickWanted(abyssal), true);
        }
        fill(base, target, c);
        if (targetMet(c.item, target)) return true;
        const marked = c.item.mods.filter((m) => !m.desecrated && !isGood(m, target));
        if (!marked.length) return false;
        c.forge(marked, grade, material);
        return targetMet(c.item, target);
      },
    });
  }
  return recipes;
}

/** One recipe per Perfect or Corrupted essence whose modifier is wanted: it replaces an unwanted line. */
function perfectEssenceRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes: Recipe[] = [];
  for (const e of data.essences.filter((x) => x.tier === "perfect" || x.tier === "corrupted")) {
    const mod = essenceMod(base, data, e.name);
    const wanted = mod && target.wanted.find((w) => satisfies(mod, w));
    if (!mod || !wanted) continue;
    const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== wanted) };
    const omen = sideOmen(mod.kind, "Crystallisation");
    recipes.push({
      id: `perfect-essence:${e.name}`,
      name: "Exalts, then {essence} on a bad line",
      nameVars: { essence: e.name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there. Keep an unwanted line on the {side} side, or fill it.", vars: { side: mod.kind } },
        { text: "Use an {omen}, then a {essence}: it removes a random {side} and adds its guaranteed modifier. If it took a wanted line, start again.", vars: { omen, essence: e.name, side: mod.kind } },
        { text: "The item can't already have a crafted modifier (an essence's): start with Alchemy, not a Greater Essence." },
      ],
      handles: ["essence"],
      adds: [mod],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        if (!exaltUntil(base, rest, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (targetMet(c.item, target)) return true;
        // Something to replace on the essence's side: an unwanted line, or an Exalt to add one.
        const junk = () => c.item.mods.some((m) => m.mod.kind === mod.kind && !m.fractured && !isGood(m, target));
        while (!junk()) {
          if (used(c.item, mod.kind) >= cap(base, c.item, mod.kind)) return false;
          c.use("exalted", [sideOmen(mod.kind, "Exaltation")]);
          if (targetMet(c.item, target)) return true;
        }
        if (c.item.mods.some((m) => m.mod.def.groups.some((g) => mod.def.groups.includes(g)))) return false;
        c.perfectEssence(e.name, mod, [omen]);
        return targetMet(c.item, target);
      },
    });
  }
  return recipes;
}

/** The Abyssal lord's omen that guarantees this modifier, when it is a lord's and the item takes it. */
function lordOmenFor(base: SimBase, w: WantedMod): string | undefined {
  const lord = base.pool.find((m) => m.source === "desecrated" && m.kind === w.kind && m.def.type === w.type)?.def.lord;
  const omen = Object.entries(LORD_OMENS).find(([, l]) => l === lord)?.[0];
  return omen && allowed(base, { rarity: "Rare", mods: [] }, "desecrate", [omen], "preserved") ? omen : undefined;
}

// ---- Recipes that chain tricks

/** Chaos Orbs on one item before the Forgemarks, in the Chaos-then-Forgemarks recipe. */
export const COMBO_CHAOS_CAP = 20;

type EssencePick = { name: string; mod: PoolMod; want: WantedMod };

/** The cheapest essence of these tiers for one of `wanted` (an essence-only modifier first). */
function essenceFor(base: SimBase, data: ModData, tiers: string[], wanted: WantedMod[]): EssencePick | undefined {
  const picks = data.essences
    .filter((e) => tiers.includes(e.tier))
    .sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier))
    .map((e) => {
      const mod = essenceMod(base, data, e.name);
      const want = mod && wanted.find((w) => satisfies(mod, w));
      return mod && want ? { name: e.name, mod, want } : undefined;
    })
    .filter((e): e is EssencePick => !!e);
  return picks.find((e) => e.want.source === "essence") ?? picks[0];
}

const LIGHT_STEP = (bone: string): Step => ({
  text: "Use {aBone} on the side of the last wanted modifier (Omen of Sinistral/Dextral Necromancy to aim it) with an Omen of Abyssal Echoes. Still not it: an Orb of Annulment with an Omen of Light (it removes only the Desecrated modifier) and a new bone, up to {cap} times.",
  vars: { aBone: aOf(bone), cap: LIGHT_CAP },
});

/**
 * An essence for one wanted modifier, then a bone with the Omen of Light loop for the Desecrated or
 * Otherworldly one: a Lesser to Greater essence first (Magic to Rare), or a Perfect/Corrupted essence
 * on a bad line after the Exalts.
 */
function essenceBoneRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const last = boneWanted(target);
  const { bone, altered, assumption } = boneOf(base, last);
  if (!last || !bone) return [];
  const others = target.wanted.filter((w) => w !== last);
  const recipes: Recipe[] = [];
  const handles: ModSource[] = ["essence", last.source!];
  const tail = [LIGHT_STEP(bone), ...(altered ? [ALTERED_STEP] : [])];

  const magic = essenceFor(base, data, MAGIC_TIERS, others);
  if (magic) {
    recipes.push({
      id: `combo-essence-bone:${magic.name}`,
      name: "{essence}, Exalts, then a bone with Omen of Light retries",
      nameVars: { essence: magic.name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation, then a {essence}: the item turns Rare with its guaranteed modifier.", vars: { essence: magic.name } },
        { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there, keeping room on the last one's side." },
        ...tail,
      ],
      assumption,
      handles,
      adds: [magic.mod],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.essence(magic.name, magic.mod);
        if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
        return lightLoop(base, target, c, bone);
      },
    });
  }

  const perfect = essenceFor(base, data, ["perfect", "corrupted"], others);
  if (perfect) {
    const { name, mod, want } = perfect;
    const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== want && w !== last) };
    const omen = sideOmen(mod.kind, "Crystallisation");
    recipes.push({
      id: `combo-perfect-bone:${name}`,
      name: "Exalts, {essence} on a bad line, then a bone with Omen of Light retries",
      nameVars: { essence: name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until the regular wanted modifiers are there, keeping room for the rest and an unwanted {side}.", vars: { side: mod.kind } },
        { text: "Use an {omen}, then a {essence}: it removes a random {side} and adds its guaranteed modifier. If it took a wanted line, start again.", vars: { omen, essence: name, side: mod.kind } },
        ...tail,
      ],
      assumption,
      handles,
      adds: [mod],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        if (!exaltUntil(base, target, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (!junkOn(base, target, c, mod.kind) || conflicts(c.item, mod)) return false;
        c.perfectEssence(name, mod, [omen]);
        return lightLoop(base, target, c, bone);
      },
    });
  }
  return recipes;
}

/** Omens and Annulments for the regular modifiers (room kept), then a bone with the Omen of Light loop for the last one. */
function omenBoneRecipes(target: CraftTarget, base: SimBase): Recipe[] {
  const last = boneWanted(target);
  const { bone, altered, assumption } = boneOf(base, last);
  if (!last || !bone || target.wanted.length < 2 || target.wanted.some((w) => w.source && w !== last)) return [];
  return [false, true]
    .filter((combined) => !combined || combinedHelps(target))
    .map((combined) => ({
      id: combined ? "combo-omens-bone:combined" : "combo-omens-bone",
      name: combined
        ? "Exalts and Annulments with combined omens, then a bone with Omen of Light retries"
        : "Exalts aimed with omens, Annulments to clean up, then a bone with Omen of Light retries",
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation and an Orb of Augmentation; keep the item only if it has a wanted modifier. Then a Regal Orb." },
        { text: "Use Exalted Orbs aimed with Sinistral/Dextral Exaltation omens, and Orbs of Annulment with Sinistral/Dextral Annulment omens to remove what's in the way, until only the last wanted modifier is missing; keep room on its side. Give up after {cap} currencies.", vars: { cap: OMEN_ACTIONS_CAP } },
        ...(combined ? COMBINED_STEPS : []),
        LIGHT_STEP(bone),
        ...(altered ? [ALTERED_STEP] : []),
      ],
      assumption,
      handles: BONE_SOURCES,
      run(rng: Rng, ledger: Ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.use("aug");
        if (!hasGood(c.item, target)) return false;
        c.use("regal");
        if (!omenLoop(base, target, c, "normal", last, combined)) return false;
        return lightLoop(base, target, c, bone);
      },
    }));
}

/** Jewels: a Liquid Emotion for one wanted modifier, then a bone with the Omen of Light loop for the Desecrated one. */
function emotionBoneRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const last = boneWanted(target);
  const { bone, assumption } = boneOf(base, last);
  if (!last || !bone) return [];
  const others = target.wanted.filter((w) => w !== last);
  const picks = EMOTION_NAMES.map((name) => {
    const mods = emotionMods(base, data, name);
    const want = others.find((w) => mods.some((m) => satisfies(m, w)));
    return want ? { name, mods, want } : undefined;
  }).filter((e) => !!e);
  const pick = picks.find((e) => e.want.source === "emotion") ?? picks[0];
  if (!pick) return [];
  const { name, mods, want } = pick;
  return [
    {
      id: `combo-emotion-bone:${name}`,
      name: "{emotion}, Exalts, then a bone with Omen of Light retries",
      nameVars: { emotion: name },
      steps: [
        startStep(target),
        { text: "Use an Orb of Transmutation, an Orb of Augmentation and a Regal Orb." },
        { text: "Use a {emotion}: it removes a random modifier and adds its own. If it isn't the wanted one, start again.", vars: { emotion: name } },
        { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there, keeping room on the last one's side." },
        LIGHT_STEP(bone),
      ],
      assumption,
      handles: ["emotion", "desecrated"],
      adds: mods,
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.use("aug");
        c.use("regal");
        c.emotion(name, mods);
        if (!c.item.mods.some((m) => satisfies(m.mod, want))) return false;
        if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
        return lightLoop(base, target, c, bone);
      },
    },
  ];
}

/** Alchemy and Exalts to fill, Chaos Orbs until one wanted modifier is left, then Forgemarks on the rest. */
function chaosForgeRecipes(target: CraftTarget, base: SimBase): Recipe[] {
  const material = reforgeMaterial(base, "normal");
  if (!material || target.wanted.length < 2) return [];
  return [
    {
      id: "combo-chaos-forgemark",
      name: "Alchemy and Chaos until one is left, then Forgemarks ({material})",
      nameVars: { material },
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs until every affix is taken." },
        { text: "Use Chaos Orbs until only one wanted modifier is missing, up to {cap}; then start again.", vars: { cap: COMBO_CHAOS_CAP } },
        { text: "Mark every unwanted modifier with {material} (one each), then reforge: each becomes a random Fractured modifier of the same kind. If the item isn't done, start again.", vars: { material } },
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        fill(base, target, c);
        for (let n = 0; missing(c.item, target).length > 1; n++) {
          if (n >= COMBO_CHAOS_CAP) return false;
          c.use("chaos");
        }
        if (targetMet(c.item, target)) return true;
        const marked = c.item.mods.filter((m) => !isGood(m, target));
        if (!marked.length) return false;
        c.forge(marked, "normal", material);
        return targetMet(c.item, target);
      },
    },
  ];
}

/**
 * Recipes that chain tricks: omens and Annulments, an essence or a Liquid Emotion (jewels) for the
 * other wanted modifiers, then a bone with the Omen of Light loop for a Desecrated or Otherworldly one;
 * Chaos Orbs, then Forgemarks.
 */
function comboRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  return [
    ...omenBoneRecipes(target, base),
    ...essenceBoneRecipes(target, base, data),
    ...emotionBoneRecipes(target, base, data),
    ...chaosForgeRecipes(target, base),
  ];
}

const EQUAL_WEIGHTS: Step = { text: "Jewel modifier weights are unknown: every modifier is counted as equally likely." };

export function recipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes = target.start ? startRecipesFor(target, base, data) : allRecipesFor(target, base, data);
  return base.equalWeights ? recipes.map((r) => ({ ...r, assumption: r.assumption ?? EQUAL_WEIGHTS })) : recipes;
}

function allRecipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const all = [
    ...regularRecipes(target, base),
    ...essenceRecipes(target, base, data),
    ...perfectEssenceRecipes(target, base, data),
    ...astridRecipes(target, base, data),
    ...emotionRecipes(target, base, data),
    ...[finishRecipe(target, base)].filter((r): r is Recipe => !!r),
    ...abyssRecipes(target, base, data),
    ...forgemarkAbyssRecipes(target, base),
    ...comboRecipes(target, base, data),
  ];
  // A wanted special modifier: only the recipes that can give it (an essence- or Emotion-only one: that
  // essence's or Emotion's recipes).
  return handled(target, all);
}

/**
 * The recipes that can give every wanted special modifier (an essence- or Emotion-only one: that essence's
 * or Emotion's) that the item you start from (`have`) doesn't already have.
 */
function handled(target: CraftTarget, all: Recipe[], have?: SimItem): Recipe[] {
  const special = target.wanted.filter((w) => w.source && !have?.mods.some((m) => satisfies(m.mod, w)));
  return all.filter((r) =>
    special.every(
      (w) => r.handles?.includes(w.source!) && (w.source !== "essence" && w.source !== "emotion" ? true : !!r.adds?.some((m: PoolMod) => satisfies(m, w))),
    ),
  );
}

// ---- From the item you have

const START_STEP: Step = { text: "Start from your item as it is now." };
const REGAL_STEP: Step = { text: "It's Magic: use a Regal Orb first." };

/**
 * Recipes that go on from the item you have (Magic or Rare) instead of a new base: what's on it stays,
 * unless a step removes it. A failed attempt costs another such item.
 */
function startRecipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const start = target.start && startSimItem(base, target.start);
  if (!start) return [];
  const magic = start.rarity === "Magic";
  const begin = magic ? [START_STEP, REGAL_STEP] : [START_STEP];
  const open = (rng: Rng, ledger: Ledger) => {
    const c = crafter(base, rng, ledger, start);
    if (c.item.rarity === "Magic") c.use("regal");
    return c;
  };
  const fractured = start.mods.some((m) => m.fractured);
  const recipes: Recipe[] = [];

  recipes.push({
    id: "start-exalts",
    name: "Your item, then Exalts",
    steps: [...begin, { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until the item is done. If a wanted modifier can no longer fit, it failed." }],
    run(rng, ledger) {
      const c = open(rng, ledger);
      return exaltUntil(base, target, c, () => targetMet(c.item, target), "normal", true);
    },
  });
  const combinedHere = combinedHelps(target, start);
  for (const combined of combinedHere ? [false, true] : [false]) {
    recipes.push({
      id: combined ? "start-omens:combined" : "start-omens",
      name: combined ? "Your item, then Exalts and Annulments with combined omens (Greater + Sinistral/Dextral)" : "Your item, then Exalts aimed with omens and Annulments to clean up",
      steps: [
        ...begin,
        { text: "When only prefixes are missing, use Exalted Orbs with an Omen of Sinistral Exaltation (only suffixes: Omen of Dextral Exaltation)." },
        { text: "When a side is full or holds a modifier that blocks a wanted one, use an Orb of Annulment with an Omen of Sinistral Annulment (prefixes) or Dextral Annulment (suffixes)." },
        ...(combined ? COMBINED_STEPS : []),
        { text: "Give up after {cap} currencies.", vars: { cap: OMEN_ACTIONS_CAP } },
      ],
      run(rng, ledger) {
        return omenLoop(base, target, open(rng, ledger), "normal", undefined, combined);
      },
    });
  }
  for (const kind of CHAOS_KINDS) {
    recipes.push({
      id: { plain: "start-chaos", whittling: "start-chaos-whittling", aimed: "start-chaos-aimed" }[kind],
      name: {
        plain: "Your item, Exalts to fill, then Chaos spam",
        whittling: "Your item, Exalts to fill, then Chaos with Omen of Whittling",
        aimed: "Your item, Exalts to fill, then Chaos with Whittling and Erasure omens",
      }[kind],
      steps: [...begin, { text: "Use Exalted Orbs until every affix is taken." }, chaosStep(kind, "")],
      run(rng, ledger) {
        const c = open(rng, ledger);
        fill(base, target, c);
        for (let chaos = 0; !targetMet(c.item, target); chaos++) {
          if (chaos >= CHAOS_CAP) return false;
          chaosOnce(c, target, kind);
        }
        return true;
      },
    });
  }
  if (!fractured) {
    for (const { grade, label } of GRADES as { grade: ForgeGrade; label: string }[]) {
      const material = reforgeMaterial(base, grade);
      if (!material) continue;
      recipes.push({
        id: `start-forgemark:${grade}`,
        name: "Your item, Exalts to fill, then Forgemarks ({material})",
        nameVars: { material },
        steps: [
          ...begin,
          { text: "Use Exalted Orbs until every affix is taken." },
          { text: "Mark every unwanted modifier with {material} (one each), then reforge: each becomes a random Fractured modifier of the same kind.", vars: { material } },
          ...(grade === "normal" ? [] : [{ text: "{grade} Forgemarks only give modifiers of level {level} or more.", vars: { grade: label, level: grade === "greater" ? 35 : 50 } }]),
        ],
        run(rng, ledger) {
          const c = open(rng, ledger);
          fill(base, target, c);
          if (targetMet(c.item, target)) return true;
          const marked = c.item.mods.filter((m) => !isGood(m, target) && !m.desecrated);
          if (!marked.length) return false;
          c.forge(marked, grade, material);
          return targetMet(c.item, target);
        },
      });
    }
  }

  // A bone for the last wanted modifier (Desecrated, Otherworldly or regular), retried with the Omen of Light.
  const last = boneWanted(target);
  const { bone, altered, assumption } = boneOf(base, last);
  // A wanted Desecrated or Otherworldly modifier already there: no other bone can be used.
  const keepsBone = start.mods.some((m) => m.desecrated && isGood(m, target));
  if (bone && !keepsBone) {
    const tail = [LIGHT_STEP(bone), ...(altered ? [ALTERED_STEP] : [])];
    const lightFirst: Step[] = start.mods.some((m) => m.desecrated) ? [{ text: "Your item already has a Desecrated modifier: remove it first with an Orb of Annulment and an Omen of Light." }] : [];
    recipes.push({
      id: "start-light",
      name: "Your item, Exalts, then a bone with Omen of Light retries",
      steps: [...begin, ...lightFirst, { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until one wanted modifier is left, with room on its side." }, ...tail],
      assumption,
      handles: BONE_SOURCES,
      run(rng, ledger) {
        const c = open(rng, ledger);
        if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
        return lightLoop(base, target, c, bone);
      },
    });
    // Only worth it when regular modifiers are missing too (otherwise it is the same as the one above).
    if (last && missing(start, target).some((w) => w !== last)) {
      for (const combined of combinedHere ? [false, true] : [false]) {
        recipes.push({
          id: combined ? "start-omens-bone:combined" : "start-omens-bone",
          name: combined ? "Your item, combined omens and Annulments, then a bone with Omen of Light retries" : "Your item, omens and Annulments, then a bone with Omen of Light retries",
          steps: [
            ...begin,
            ...lightFirst,
            { text: "Use Exalted Orbs aimed with Sinistral/Dextral Exaltation omens, and Orbs of Annulment with Sinistral/Dextral Annulment omens to remove what's in the way, until only the last wanted modifier is missing; keep room on its side. Give up after {cap} currencies.", vars: { cap: OMEN_ACTIONS_CAP } },
            ...(combined ? COMBINED_STEPS : []),
            ...tail,
          ],
          assumption,
          handles: BONE_SOURCES,
          run(rng, ledger) {
            const c = open(rng, ledger);
            if (!omenLoop(base, target, c, "normal", last, combined)) return false;
            return lightLoop(base, target, c, bone);
          },
        });
      }
    }
    if (!start.mods.some((m) => m.desecrated)) {
      recipes.push({
        id: "start-full-bone",
        name: "Your item, Exalts to fill, then a bone aimed at the bad line with a Necromancy omen",
        steps: [
          ...begin,
          { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until one wanted modifier is left, then Exalted Orbs until every affix is taken." },
          { text: "Use {aBone} with an Omen of Sinistral Necromancy (prefix) or Dextral Necromancy (suffix) on the side of the missing modifier: on a full item it replaces a random line of that side. Reveal it at the Well of Souls and pick the wanted modifier if offered.", vars: { aBone: aOf(bone) } },
          ...(altered ? [ALTERED_STEP] : []),
        ],
        assumption,
        handles: BONE_SOURCES,
        run(rng, ledger) {
          const c = open(rng, ledger);
          if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
          fill(base, target, c);
          if (targetMet(c.item, target)) return true;
          const want = lastOnJunk(target, c.item);
          if (!want) return false;
          const lordOmen = want.source === "desecrated" ? lordOmenFor(base, want) : undefined;
          c.desecrate(want.kind, bone, [sideOmen(want.kind, "Necromancy"), ...(lordOmen ? [lordOmen] : [])], pickWanted(want));
          return targetMet(c.item, target);
        },
      });
    }
  }

  // A Perfect or Corrupted essence on a bad line, for a wanted modifier it gives.
  for (const e of data.essences.filter((x) => x.tier === "perfect" || x.tier === "corrupted")) {
    const mod = essenceMod(base, data, e.name);
    const wanted = mod && target.wanted.find((w) => satisfies(mod, w));
    if (!mod || !wanted || start.mods.some((m) => m.crafted)) continue;
    const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== wanted) };
    const omen = sideOmen(mod.kind, "Crystallisation");
    recipes.push({
      id: `start-perfect-essence:${e.name}`,
      name: "Your item, Exalts, then {essence} on a bad line",
      nameVars: { essence: e.name },
      steps: [
        ...begin,
        { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there. Keep an unwanted line on the {side} side, or add one.", vars: { side: mod.kind } },
        { text: "Use an {omen}, then a {essence}: it removes a random {side} and adds its guaranteed modifier.", vars: { omen, essence: e.name, side: mod.kind } },
      ],
      handles: ["essence"],
      adds: [mod],
      run(rng, ledger) {
        const c = open(rng, ledger);
        if (!exaltUntil(base, rest, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (targetMet(c.item, target)) return true;
        if (!junkOn(base, target, c, mod.kind) || conflicts(c.item, mod)) return false;
        c.perfectEssence(e.name, mod, [omen]);
        return targetMet(c.item, target);
      },
    });
  }

  // A Bloodmark on an unwanted suffix, for a wanted Bloodforged one.
  const blood = target.wanted.find((w) => w.source === "bloodforged");
  const bloodMaterial = blood && !fractured ? reforgeMaterial(base, "bloodmark") : undefined;
  if (blood && bloodMaterial) {
    recipes.push({
      id: "start-bloodmark",
      name: "Your item, Exalts, then a Bloodmark",
      steps: [
        ...begin,
        { text: "Use Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) until every other wanted modifier is there, keeping an unwanted suffix." },
        { text: "Mark the unwanted suffix with {material} and reforge: it becomes a random Bloodforged suffix, Fractured.", vars: { material: bloodMaterial } },
      ],
      assumption: UNKNOWN_WEIGHTS,
      handles: ["bloodforged"],
      run(rng, ledger) {
        const c = open(rng, ledger);
        const rest: CraftTarget = { ...target, wanted: target.wanted.filter((w) => w !== blood) };
        if (!exaltUntil(base, rest, c, () => targetMet(c.item, rest), "normal", true)) return false;
        if (!junkOn(base, target, c, "suffix")) return false;
        const junk = c.item.mods.find((m) => m.mod.kind === "suffix" && !m.fractured && !m.crafted && !isGood(m, target))!;
        c.bloodmark(junk, bloodMaterial);
        return targetMet(c.item, target);
      },
    });
  }

  return handled(target, recipes, start);
}
