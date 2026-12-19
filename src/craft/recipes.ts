// Ways of crafting a target, each as a policy the simulation can follow: which currency next, and
// when to give up on the item and start again with a new base. One run = one attempt (one base).

import type { CurrencyId, Grade } from "../item/currency";
import type { ModData } from "../item/possible-mods";
import type { Rng } from "./rng";
import {
  ABYSS_ESSENCE,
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
import type { CraftTarget, WantedMod } from "./target";

/** Materials spent, by English game name. */
export type Ledger = Map<string, number>;

/** Key of the base item in a ledger (not a game name). */
export const BASE_ITEM = "Base item";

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

const ECHOES = "Omen of Abyssal Echoes";
/** Omen of Light loops (Annulment, then a new bone) on one item at most. */
export const LIGHT_CAP = 10;

const sideOmen = (side: Side, kind: "Exaltation" | "Annulment" | "Necromancy" | "Crystallisation") =>
  `Omen of ${side === "prefix" ? "Sinistral" : "Dextral"} ${kind}`;

const spend = (ledger: Ledger, name: string, n = 1) => ledger.set(name, (ledger.get(name) ?? 0) + n);

/** Runs currencies on one item, counting what they cost. */
function crafter(base: SimBase, rng: Rng, ledger: Ledger) {
  const item: SimItem = newItem();
  spend(ledger, BASE_ITEM);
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
      desecrate(base, item, side, rng, choose, omens, "preserved", echoes);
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

/** Sinistral/Dextral Annulment on the side that can't take its missing mods; Exalts (aimed) otherwise. */
function omenLoop(base: SimBase, target: CraftTarget, c: Crafter, grade: Grade): boolean {
  for (let n = 0; n < OMEN_ACTIONS_CAP; n++) {
    if (targetMet(c.item, target)) return true;
    const p = sideNeeds(base, c.item, target, "prefix");
    const s = sideNeeds(base, c.item, target, "suffix");
    if (!p.ok) c.use("annul", ["Omen of Sinistral Annulment"]);
    else if (!s.ok) c.use("annul", ["Omen of Dextral Annulment"]);
    else if (p.need > 0 && s.need === 0) c.use("exalted", ["Omen of Sinistral Exaltation"], grade);
    else if (s.need > 0 && p.need === 0) c.use("exalted", ["Omen of Dextral Exaltation"], grade);
    else c.use("exalted", [], grade);
  }
  return targetMet(c.item, target);
}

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

function regularRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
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

  for (const whittling of [false, true]) {
    recipes.push({
      id: whittling ? "alch-chaos-whittling" : "alch-chaos",
      name: whittling ? "Alchemy, Exalts to fill, then Chaos with Omen of Whittling" : "Alchemy, Exalts to fill, then Chaos spam",
      steps: [
        startStep(target),
        { text: "Use an Orb of Alchemy, then Exalted Orbs until every affix is taken." },
        whittling
          ? { text: "Use Chaos Orbs with an Omen of Whittling (each removes the lowest level modifier and adds a random one) until the item is done, up to {cap}; then start again.", vars: { cap: CHAOS_CAP } }
          : { text: "Use Chaos Orbs (each replaces a random modifier) until the item is done, up to {cap}; then start again.", vars: { cap: CHAOS_CAP } },
      ],
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("alch");
        fill(base, target, c);
        for (let chaos = 0; !targetMet(c.item, target); chaos++) {
          if (chaos >= CHAOS_CAP) return false;
          c.use("chaos", whittling ? ["Omen of Whittling"] : []);
        }
        return true;
      },
    });
  }

  // One recipe per essence that guarantees a wanted modifier at a good enough tier.
  for (const e of data.essences.filter((x) => ["lesser", "normal", "greater"].includes(x.tier))) {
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
      run(rng, ledger) {
        const c = crafter(base, rng, ledger);
        c.use("transmute");
        c.essence(e.name, mod);
        return exaltToTarget(base, target, c);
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

/**
 * Alchemy and Exalts for the regular modifiers, then a Bloodmark for a wanted Bloodforged suffix
 * and an Abyssal bone for the last one (a wanted Desecrated modifier, or the last regular one).
 */
function finishRecipe(target: CraftTarget, base: SimBase): Recipe | undefined {
  const abyssal = target.wanted.find((w) => w.source === "desecrated");
  const blood = target.wanted.find((w) => w.source === "bloodforged");
  const bone = boneName(base);
  if ((abyssal || !blood) && !bone) return undefined; // can't be desecrated
  const bloodMaterial = blood ? reforgeMaterial(base, "bloodmark") : undefined;
  if (blood && !bloodMaterial) return undefined;
  const lordOmen = abyssal ? lordOmenFor(base, abyssal) : undefined;
  const desecrating = !!bone && (abyssal || !blood);

  const steps: Step[] = [startStep(target), { text: "Use an Orb of Alchemy, then Exalted Orbs (aimed with Sinistral/Dextral Exaltation omens) for the regular wanted modifiers, keeping room for the rest." }];
  if (blood) steps.push({ text: "Mark an unwanted suffix with {material} and reforge: it becomes a random Bloodforged suffix, Fractured. Start again if it isn't the wanted one.", vars: { material: bloodMaterial! } });
  if (desecrating) {
    steps.push({
      text: abyssal ? "Use a {bone} on the side of the wanted Desecrated modifier (Omen of Sinistral/Dextral Necromancy to aim it)." : "Use a {bone} for the last missing modifier (Omen of Sinistral/Dextral Necromancy to aim it).",
      vars: { bone: bone! },
    });
    if (lordOmen) steps.push({ text: "Add an {omen}: the Desecrated modifier is one of that Abyssal lord's.", vars: { omen: lordOmen } });
    steps.push({ text: "Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again." });
  }

  return {
    id: "finish",
    name: abyssal || !blood ? (blood ? "Exalts, a Bloodmark, then an Abyssal bone" : "Exalts, then an Abyssal bone to finish") : "Exalts, then a Bloodmark to finish",
    steps,
    assumption: UNKNOWN_WEIGHTS,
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

const pickWanted = (want: WantedMod) => (options: PoolMod[]) => options.find((o) => satisfies(o, want)) ?? null;

/**
 * Abyss tricks: Essence of the Abyss with a Crystallisation omen (the Mark of the Abyssal Lord takes a
 * line of the chosen side, and the next bone lands on it), a bone on a full item aimed with a Necromancy
 * omen, and the Omen of Light loop (Annulment removes only the Desecrated modifier, then a new bone).
 */
function abyssRecipes(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const bone = boneName(base);
  if (!bone) return [];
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
        { text: "Use a {bone}: it replaces exactly the Mark (no omens work on this bone). Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again.", vars: { bone } },
        { text: "The item can't already have a crafted modifier (an essence's): start with Alchemy, not a Greater Essence." },
      ],
      assumption: UNKNOWN_WEIGHTS,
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
      { text: "Use a {bone} with an Omen of Sinistral Necromancy (prefix) or Dextral Necromancy (suffix) on the side of the missing modifier: on a full item it replaces a random line of that side. If it took a wanted line, start again.", vars: { bone } },
      { text: "Reveal it at the Well of Souls and pick the wanted modifier if offered; otherwise start again." },
    ],
    assumption: UNKNOWN_WEIGHTS,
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
      { text: "Use a {bone} on that side (Omen of Sinistral/Dextral Necromancy to aim it, and the Abyssal lord's omen for a lord's modifier) with an Omen of Abyssal Echoes: if the Well of Souls offers nothing wanted, reroll the options once.", vars: { bone } },
      { text: "Still not it: use an Orb of Annulment with an Omen of Light (it removes only the Desecrated modifier) and use a new bone. Up to {cap} times, then start again.", vars: { cap: LIGHT_CAP } },
    ],
    assumption: UNKNOWN_WEIGHTS,
    run(rng, ledger) {
      const c = crafter(base, rng, ledger);
      c.use("alch");
      if (!exaltUntil(base, target, c, () => missing(c.item, target).length <= 1, "normal", true)) return false;
      if (targetMet(c.item, target)) return true;
      const want = missing(c.item, target)[0];
      if (used(c.item, want.kind) >= cap(base, c.item, want.kind)) return false;
      const other: Side = want.kind === "prefix" ? "suffix" : "prefix";
      const lordOmen = want.source === "desecrated" ? lordOmenFor(base, want) : undefined;
      const omens = [...(used(c.item, other) < cap(base, c.item, other) ? [sideOmen(want.kind, "Necromancy")] : []), ...(lordOmen ? [lordOmen] : [])];
      for (let n = 0; ; n++) {
        c.desecrate(want.kind, bone, omens, pickWanted(want), true);
        if (targetMet(c.item, target)) return true;
        if (n >= LIGHT_CAP) return false;
        c.use("annul", ["Omen of Light"]);
      }
    },
  });

  return recipes;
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
    .filter((e) => ["lesser", "normal", "greater"].includes(e.tier))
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
  const abyssal = target.wanted.find((w) => w.source === "desecrated");
  const bone = boneName(base);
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
        { text: "Use a {bone} on that side (Omen of Sinistral/Dextral Necromancy to aim it, and the Abyssal lord's omen for a lord's modifier). If the Well of Souls doesn't offer it, use an Orb of Annulment with an Omen of Light and a new bone, up to {cap} times.", vars: { bone, cap: LIGHT_CAP } },
        { text: "Use Exalted Orbs until every affix is taken." },
        { text: "Mark every unwanted modifier with {material} (one each, not the Desecrated one), then reforge: each becomes a random Fractured modifier of the same kind.", vars: { material } },
        ...(grade === "normal" ? [] : [{ text: "{grade} Forgemarks only give modifiers of level {level} or more.", vars: { grade: label, level: grade === "greater" ? 35 : 50 } }]),
      ],
      assumption: UNKNOWN_WEIGHTS,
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

const EQUAL_WEIGHTS: Step = { text: "Jewel modifier weights are unknown: every modifier is counted as equally likely." };

export function recipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  const recipes = allRecipesFor(target, base, data);
  return base.equalWeights ? recipes.map((r) => ({ ...r, assumption: r.assumption ?? EQUAL_WEIGHTS })) : recipes;
}

function allRecipesFor(target: CraftTarget, base: SimBase, data: ModData): Recipe[] {
  // An Emotion-only modifier: only that Emotion's recipe (its line is the jewel's one crafted modifier).
  const only = target.wanted.filter((w) => w.source === "emotion");
  if (only.length) return emotionRecipes(target, base, data).filter((r) => only.some((w) => emotionMods(base, data, r.nameVars!.emotion).some((m) => satisfies(m, w))));
  const special = target.wanted.some((w) => w.source);
  const finish = finishRecipe(target, base);
  // A Bloodforged modifier needs the Bloodmark: only the finish recipe does both.
  const abyss = target.wanted.some((w) => w.source === "bloodforged") ? [] : abyssRecipes(target, base, data);
  if (special) return [...(finish ? [finish] : []), ...abyss, ...forgemarkAbyssRecipes(target, base)];
  return [
    ...regularRecipes(target, base, data),
    ...perfectEssenceRecipes(target, base, data),
    ...astridRecipes(target, base, data),
    ...emotionRecipes(target, base, data),
    ...(finish ? [finish] : []),
    ...abyss,
  ];
}
