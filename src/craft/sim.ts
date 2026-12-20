// A virtual item and the currencies applied to it at random, by the same rules as the crafting tab:
// applyCurrency (currency.ts) decides whether a currency can be used and on which side it adds,
// the base's mod pool and the poe2db spawn weights decide what rolls.
//
// Desecrated (Abyss) and Bloodforged (Conquerors of Wraeclast) modifiers have no known weights:
// where they roll, the simulation gives every family the same chance (see WELL_OPTIONS too).

import { applyCurrency, currencyById, type CurrencyId, type Grade } from "../item/currency";
import type { ParsedItem } from "../item/parser";
import { canSpawn, modPool, weightOf, type ModData, type ModDef, type PossibleMods } from "../item/possible-mods";
import { ESSENCE_ONLY, OTHERWORLDLY } from "./extra-mods";
import { weightedIndex, type Rng } from "./rng";
import type { CraftTarget, ModSource, StartItem, WantedMod } from "./target";

export type Side = "prefix" | "suffix";
export type Rarity = "Normal" | "Magic" | "Rare";

/** A modifier the base can roll, with what the simulation needs. */
export interface PoolMod {
  def: ModDef;
  kind: Side;
  /** 1 = best tier of its family on the base (same numbering as the crafting tab). */
  tier: number;
  /** Spawn weight; undefined when poe2db doesn't know it (never rolled by regular currencies then). */
  weight?: number;
  /** Desecration-only (Abyss), Otherworldly, Bloodforged, Liquid Emotion-only or essence-only modifier; undefined for the regular pool. */
  source?: ModSource;
  /** Potent Liquid Contempt: one more modifier allowed on this side. */
  allows?: Side;
}

export interface SimMod {
  mod: PoolMod;
  fractured?: boolean;
  /** Added by an Abyssal bone: the item can't be desecrated again. */
  desecrated?: boolean;
  /** Added by an essence: an item holds one crafted modifier at most. */
  crafted?: boolean;
}

export interface SimItem {
  rarity: Rarity;
  mods: SimMod[];
  /** Astrid's Creativity socketed: one more crafted modifier allowed. */
  astrid?: boolean;
}

/** What stays the same for every attempt on one base. */
export interface SimBase {
  baseName: string;
  itemClass: string;
  itemLevel: number;
  /** Rare prefixes (and suffixes) at most: 3, or 2 on jewels. */
  rareMax: number;
  /** Regular modifiers, then the Desecrated-only and Bloodforged ones (source set). */
  pool: PoolMod[];
  /** Some regular mods that can roll here have no known weight: they never roll in the simulation. */
  unknownWeights: boolean;
  /** Jewels: poe2db has no weights for them, so every modifier counts as equally likely. */
  equalWeights?: boolean;
}

/** Options the Well of Souls offers when it reveals a Desecrated modifier (assumed; you pick one). */
export const WELL_OPTIONS = 3;

/** Thrown when a currency can't be used where a recipe uses it (a recipe bug, or an impossible state). */
export class CannotApply extends Error {}

/** Families of mods, tiers numbered from the highest level (the crafting tab's numbering). */
function tiered(defs: ModDef[], keep: (d: ModDef) => boolean, make: (d: ModDef, tier: number) => PoolMod): PoolMod[] {
  const families = new Map<string, ModDef[]>();
  for (const def of defs) {
    if (def.kind !== "prefix" && def.kind !== "suffix") continue;
    const key = `${def.kind}:${def.type}`;
    families.set(key, [...(families.get(key) ?? []), def]);
  }
  const pool: PoolMod[] = [];
  for (const list of families.values()) {
    [...list].sort((a, b) => b.level - a.level).forEach((def, i) => keep(def) && pool.push(make(def, i + 1)));
  }
  return pool;
}

export function simBase(target: Pick<CraftTarget, "baseName" | "itemLevel">, data: ModData): SimBase | undefined {
  const base = data.bases[target.baseName];
  if (!base) return undefined;
  const known = weightOf(target.baseName, data);
  // Jewels have no published weights: every modifier that can roll counts as equally likely.
  const equalWeights = base.itemClass === "Jewel";
  const weight = (def: ModDef) => known(def) ?? (equalWeights ? 1 : undefined);
  const ilvl = target.itemLevel;
  let unknownWeights = false;
  const regular = tiered(
    modPool(target.baseName, data),
    (d) => d.level <= ilvl,
    (def, tier) => {
      const w = weight(def);
      if (w === undefined) unknownWeights = true;
      return { def, kind: def.kind as Side, tier, weight: w };
    },
  );
  // Desecration-only modifiers ignore the item level (see possible-mods.ts).
  const desecrated = tiered(
    data.desecrated.filter((m) => canSpawn(m, base)),
    () => true,
    (def, tier) => ({ def, kind: def.kind as Side, tier, source: "desecrated" }),
  );
  // Bloodforged modifiers need an item of level 65 or more.
  const bloodforged =
    ilvl >= 65
      ? tiered(
          (data.bloodforged ?? []).filter((m) => canSpawn(m, base)),
          (d) => d.level <= ilvl,
          (def, tier) => ({ def, kind: def.kind as Side, tier, source: "bloodforged" }),
        )
      : [];
  // Otherworldly modifiers (Altered Collarbone): each rolls on one class of jewellery or belts.
  const otherworldly = tiered(
    OTHERWORLDLY.filter((o) => base.tags.includes(o.cls)).map((o) => ({ ...o, domain: "desecrated", level: 1, spawn: [[o.cls, 1]] as [string, number][] })),
    () => true,
    (def, tier) => ({ def, kind: def.kind as Side, tier, source: "otherworldly" }),
  );
  const rareMax = base.itemClass.endsWith("Jewel") ? 2 : 3;
  const emotionOnly = emotionOnlyMods(target.baseName, data);
  const essenceOnly = essenceOnlyMods(base.itemClass, regular, data);
  return {
    baseName: target.baseName,
    itemClass: base.itemClass,
    itemLevel: ilvl,
    rareMax,
    pool: [...regular, ...desecrated, ...otherworldly, ...bloodforged, ...emotionOnly, ...essenceOnly],
    unknownWeights,
    equalWeights: equalWeights || undefined,
  };
}

/** Modifiers only an essence gives on this item class (families missing from the regular pool). */
function essenceOnlyMods(itemClass: string, regular: PoolMod[], data: ModData): PoolMod[] {
  const defs = new Map<string, ModDef>();
  for (const e of data.essences) {
    for (const t of e.targets) {
      const extra = t.type ? ESSENCE_ONLY[t.type] : undefined;
      if (!t.kind || !t.type || !extra || !t.classes.includes(itemClass)) continue;
      if (regular.some((m) => m.kind === t.kind && m.def.type === t.type)) continue;
      const id = `Essence:${t.kind}:${t.type}:${t.text}`;
      if (!defs.has(id)) defs.set(id, { id, name: extra.name, kind: t.kind, domain: "item", type: t.type, groups: extra.groups, level: extra.level, text: t.text, spawn: [] });
    }
  }
  return tiered([...defs.values()], () => true, (def, tier) => ({ def, kind: def.kind as Side, tier, source: "essence" }));
}

export const newItem = (): SimItem => ({ rarity: "Normal", mods: [] });

/** The item you start from, on this base; undefined when one of its modifiers isn't in the base's pool. */
export function startSimItem(base: SimBase, start: StartItem): SimItem | undefined {
  const mods: SimMod[] = [];
  for (const s of start.mods) {
    const mod = base.pool.find((m) => m.kind === s.kind && m.def.type === s.type && m.tier === s.tier && (m.source ?? undefined) === (s.source ?? undefined));
    if (!mod) return undefined;
    mods.push({ mod, ...(s.fractured ? { fractured: true } : {}), ...(s.desecrated || s.source === "desecrated" || s.source === "otherworldly" ? { desecrated: true } : {}), ...(s.source === "essence" ? { crafted: true } : {}) });
  }
  return { rarity: start.rarity, mods };
}

export const used = (item: SimItem, side: Side) => item.mods.filter((m) => m.mod.kind === side).length;

/** Modifiers a side can hold: 1 on Magic items, 3 on Rare ones (2 on jewels, +1 with Potent Liquid Contempt). */
export function cap(base: SimBase, item: SimItem, side: Side): number {
  if (item.rarity === "Magic") return 1;
  if (item.rarity !== "Rare") return 0;
  return base.rareMax + item.mods.filter((m) => m.mod.allows === side).length;
}

export const isFull = (base: SimBase, item: SimItem) => used(item, "prefix") >= cap(base, item, "prefix") && used(item, "suffix") >= cap(base, item, "suffix");

function takenGroups(item: SimItem, except?: SimMod): Set<string> {
  return new Set(item.mods.filter((m) => m !== except).flatMap((m) => m.mod.def.groups));
}

const free = (item: SimItem, groups: string[], except?: SimMod) => {
  const taken = takenGroups(item, except);
  return !groups.some((g) => taken.has(g));
};

/** The item as the crafting tab's code sees it. */
export function toParsedItem(base: SimBase, item: SimItem): ParsedItem {
  return {
    itemClass: base.itemClass,
    rarity: item.rarity,
    baseType: base.baseName,
    itemLevel: base.itemLevel,
    corrupted: false,
    unidentified: false,
    isAdvancedCopy: true,
    runes: [],
    enchants: [],
    mods: item.mods.map((m) => ({
      kind: m.mod.kind,
      name: m.mod.def.name,
      tier: m.mod.tier,
      tags: [],
      lines: [m.mod.def.text],
      qualifier: [m.fractured ? "Fractured" : "", m.desecrated ? "Desecrated" : ""].filter(Boolean).join(" ") || undefined,
    })),
  };
}

/** A pool that never runs out, for applyCurrency: only its error, allowed sides and materials are used here. */
const STUB: PossibleMods = (() => {
  const family = { type: "stub", kind: "prefix" as const, tiers: [{ tier: 1, name: "", level: 1000, text: "" }], allTiers: [] };
  return { baseName: "", prefixes: [family], suffixes: [{ ...family, kind: "suffix" }] };
})();

interface Allowed {
  prefix: boolean;
  suffix: boolean;
  minLevel: number;
  /** Reforging materials, Abyssal bone: what to buy. */
  materials: string[];
}

/** Whether the currency can be used now (and on which sides it adds), by applyCurrency's rules. */
export function allowed(base: SimBase, item: SimItem, id: CurrencyId, omens: string[] = [], grade: Grade = "normal"): Allowed | null {
  // A lord's omen only keeps that lord's modifiers: the stub families belong to that lord.
  const lord = omens.map((o) => LORD_OMENS[o]).find(Boolean);
  const stubbed: PossibleMods = lord
    ? { baseName: base.baseName, prefixes: STUB.prefixes.map((f) => ({ ...f, lord })), suffixes: STUB.suffixes.map((f) => ({ ...f, lord })) }
    : { baseName: base.baseName, prefixes: STUB.prefixes, suffixes: STUB.suffixes };
  const extra = item.mods.find((m) => m.mod.allows);
  const spare = extra ? item.mods.find((m) => m !== extra && m.mod.kind === extra.mod.allows) : undefined;
  const view = spare ? { ...item, mods: item.mods.filter((m) => m !== spare) } : item;
  const out = applyCurrency(toParsedItem(base, view), stubbed, id, grade, {
    omens,
    itemClass: base.itemClass,
    desecrated: stubbed,
    bloodforged: stubbed,
  });
  if (out.error) return null;
  const materials = out.bone ? [out.bone.name] : (out.materials ?? []).map((m) => m.name);
  return { prefix: out.prefixes !== null, suffix: out.suffixes !== null, minLevel: out.minLevel, materials };
}

/** Name to buy for a currency of a grade ("Greater Exalted Orb"…). */
export function materialName(id: CurrencyId, grade: Grade = "normal"): string {
  const c = currencyById(id);
  const label = c.grades?.find((g) => g.id === grade)?.label;
  return grade === "greater" || grade === "perfect" ? `${label} ${c.name}` : c.name;
}

/** Adds one random modifier on the allowed sides that have room; false when nothing can roll. */
function addRandom(base: SimBase, item: SimItem, rng: Rng, sides: Side[], minLevel = 0, fractured = false): boolean {
  const open = sides.filter((s) => used(item, s) < cap(base, item, s));
  if (!open.length) return false;
  const taken = takenGroups(item);
  const candidates = base.pool.filter(
    (m) => !m.source && open.includes(m.kind) && m.def.level >= minLevel && m.weight && !m.def.groups.some((g) => taken.has(g)),
  );
  const i = weightedIndex(
    candidates.map((m) => m.weight!),
    rng,
  );
  if (i < 0) return false;
  item.mods.push({ mod: candidates[i], fractured: fractured || undefined });
  return true;
}

const removable = (item: SimItem, side?: Side) => item.mods.filter((m) => !m.fractured && (!side || m.mod.kind === side));

/** Removes random modifiers (not Fractured ones); returns what went. */
function removeRandom(item: SimItem, rng: Rng, side?: Side, count = 1): SimMod[] {
  const gone: SimMod[] = [];
  for (let n = 0; n < count; n++) {
    const list = removable(item, side);
    if (!list.length) break;
    gone.push(...item.mods.splice(item.mods.indexOf(list[Math.floor(rng() * list.length)]), 1));
  }
  return gone;
}

/** Omen of Whittling: the lowest level modifier goes (a tie is broken at random). */
function removeLowest(item: SimItem, rng: Rng, side?: Side): void {
  const list = removable(item, side);
  if (!list.length) return;
  const lowest = Math.min(...list.map((m) => m.mod.def.level));
  const picked = list.filter((m) => m.mod.def.level === lowest);
  item.mods.splice(item.mods.indexOf(picked[Math.floor(rng() * picked.length)]), 1);
}

const sidesOf = (a: Allowed): Side[] => [...(a.prefix ? ["prefix" as const] : []), ...(a.suffix ? ["suffix" as const] : [])];
const has = (omens: string[], short: string) => omens.includes(`Omen of ${short}`);

/**
 * Applies a currency to the item (in place). Throws CannotApply when the rules forbid it.
 * Supported: transmute, aug, regal, alch, exalted, chaos, annul, fracture (any grade they have).
 * Essences, reforging and desecration have their own functions below.
 */
export function apply(base: SimBase, item: SimItem, id: CurrencyId, rng: Rng, omens: string[] = [], grade: Grade = "normal"): void {
  const a = allowed(base, item, id, omens, grade);
  if (!a) throw new CannotApply(id);
  const sides = sidesOf(a);
  switch (id) {
    case "transmute":
      item.rarity = "Magic";
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "aug":
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "regal":
      item.rarity = "Rare";
      addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "alch": {
      item.rarity = "Rare";
      item.mods = item.mods.filter((m) => m.fractured);
      const forced: Side | undefined = has(omens, "Sinistral Alchemy") ? "prefix" : has(omens, "Dextral Alchemy") ? "suffix" : undefined;
      for (let n = 0; n < 4; n++) {
        if (forced && used(item, forced) < cap(base, item, forced)) addRandom(base, item, rng, [forced]);
        else addRandom(base, item, rng, ["prefix", "suffix"]);
      }
      return;
    }
    case "exalted":
      addRandom(base, item, rng, sides, a.minLevel);
      if (has(omens, "Greater Exaltation")) addRandom(base, item, rng, sides, a.minLevel);
      return;
    case "chaos": {
      const side: Side | undefined = has(omens, "Sinistral Erasure") ? "prefix" : has(omens, "Dextral Erasure") ? "suffix" : undefined;
      if (has(omens, "Whittling")) removeLowest(item, rng, side);
      else removeRandom(item, rng, side);
      addRandom(base, item, rng, ["prefix", "suffix"], a.minLevel);
      return;
    }
    case "annul": {
      if (has(omens, "Light")) {
        // Omen of Light: only the Desecrated modifier goes.
        const d = item.mods.findIndex((m) => m.desecrated && !m.fractured);
        if (d < 0) throw new CannotApply(id);
        item.mods.splice(d, 1);
        return;
      }
      const side: Side | undefined = has(omens, "Sinistral Annulment") ? "prefix" : has(omens, "Dextral Annulment") ? "suffix" : undefined;
      removeRandom(item, rng, side, has(omens, "Greater Annulment") ? 2 : 1);
      return;
    }
    case "fracture": {
      const candidates = item.mods.filter((m) => !m.fractured && !m.desecrated);
      candidates[Math.floor(rng() * candidates.length)].fractured = true;
      return;
    }
    default:
      throw new CannotApply(id);
  }
}

// ---- Essences

/** An essence's guaranteed modifier on this base, when it has one here. */
export function essenceMod(base: SimBase, data: ModData, essenceName: string): PoolMod | undefined {
  const essence = data.essences.find((e) => e.name === essenceName);
  const target = essence?.targets.find((t) => t.classes.includes(base.itemClass) && t.kind);
  if (!target?.kind) return undefined;
  const kind = target.kind;
  const pooled = base.pool.find((m) => (!m.source || m.source === "essence") && m.kind === kind && m.def.type === target.type && m.def.text === target.text);
  if (pooled) return pooled;
  // Perfect essences often add a tier the base can't roll: rank it among the family's tiers here.
  const def = data.mods.find((d) => d.kind === kind && d.type === target.type && d.text === target.text);
  const family = base.pool.filter((m) => !m.source && m.kind === kind && m.def.type === target.type);
  if (!def || !family.length) return undefined; // a family only essences give: it can't be picked as a target
  const below = family.filter((m) => m.def.level <= def.level).sort((x, y) => y.def.level - x.def.level)[0];
  return { def, kind, tier: below?.tier ?? Math.max(...family.map((m) => m.tier)) + 1 };
}

/** No room for another crafted (essence) modifier: one per item, two with Astrid's Creativity. */
export const craftedFull = (item: SimItem) => item.mods.filter((m) => m.crafted).length >= (item.astrid ? 2 : 1);

/** Lesser to Greater essence on a Magic item: Rare, plus the guaranteed (crafted) modifier. Throws when it can't. */
export function applyEssence(item: SimItem, mod: PoolMod): void {
  if (item.rarity !== "Magic" || craftedFull(item)) throw new CannotApply("essence");
  if (!free(item, mod.def.groups)) throw new CannotApply("essence");
  item.rarity = "Rare";
  item.mods.push({ mod, crafted: true });
}

const crystallisation = (omens: string[]): Side | undefined =>
  has(omens, "Sinistral Crystallisation") ? "prefix" : has(omens, "Dextral Crystallisation") ? "suffix" : undefined;

/**
 * Perfect or Corrupted essence on a Rare item: removes a random modifier (a prefix with Omen of
 * Sinistral Crystallisation, a suffix with Dextral; from the essence's side when that side is full),
 * then adds the guaranteed crafted modifier. Returns the removed modifier.
 */
export function applyPerfectEssence(base: SimBase, item: SimItem, mod: PoolMod, rng: Rng, omens: string[] = []): SimMod {
  if (item.rarity !== "Rare" || craftedFull(item) || !free(item, mod.def.groups)) throw new CannotApply("essence");
  const side = crystallisation(omens);
  const from = used(item, mod.kind) >= cap(base, item, mod.kind) ? mod.kind : side;
  if (side && from !== side) throw new CannotApply("essence");
  const [gone] = removeRandom(item, rng, from);
  if (!gone) throw new CannotApply("essence");
  item.mods.push({ mod, crafted: true });
  return gone;
}

// ---- Astrid's Creativity (rune): one more crafted modifier

export const ASTRID = "Astrid's Creativity";
export const ARTIFICER = "Artificer's Orb";

/** Weapons and armour take augments (runes); jewellery, belts, quivers and jewels don't. */
export function takesAugment(base: SimBase, data: ModData): boolean {
  if (["Amulet", "Ring", "Belt", "Quiver"].includes(base.itemClass)) return false;
  return abyssEssenceFits(base, data); // its classes: every piece of equipment
}

/** Astrid's Creativity in an augment socket (added with an Artificer's Orb). */
export function socketAstrid(base: SimBase, data: ModData, item: SimItem): void {
  if (!takesAugment(base, data) || item.astrid) throw new CannotApply("astrid");
  item.astrid = true;
}

// ---- Liquid Emotions on jewels

/** The modifier each Liquid Emotion adds on a Ruby, a Sapphire and an Emerald (a Diamond: one of them). */
export const EMOTIONS: [string, [string, string, string]][] = [
  ["Diluted Liquid Ire", ["GlobalPhysicalDamageReductionRatingPercent", "GlobalEnergyShieldPercent", "GlobalEvasionRatingPercent"]],
  ["Diluted Liquid Guilt", ["FireDamagePercentage", "ColdDamagePercentage", "LightningDamagePercentage"]],
  ["Diluted Liquid Greed", ["PhysicalDamagePercent", "IncreasedChaosDamage", "ElementalDamagePercent"]],
  ["Liquid Paranoia", ["AttackDamage", "IncreasedCastSpeed", "IncreasedAttackSpeed"]],
  ["Liquid Envy", ["LifeCost", "WeaponSpellDamage", "GlobalCooldownRecovery"]],
  ["Liquid Disgust", ["LifeRegenerationRate", "ManaGainedOnKillPercentage", "MaximumLifeOnKillPercent"]],
  ["Liquid Despair", ["RageOnHit", "SkillEffectDuration", "AilmentEffect"]],
  ["Concentrated Liquid Fear", ["CriticalStrikeMultiplier", "CriticalStrikeMultiplier", "CriticalStrikeMultiplier"]],
  ["Concentrated Liquid Suffering", ["MaximumRage", "AreaOfEffect", "MovementVelocity"]],
  ["Concentrated Liquid Isolation", ["MaximumFireResist", "MaximumColdResist", "MaximumLightningResistance"]],
];

/** Ancient Liquid Emotions, on Time-Lost jewels: same layout (the radius modifiers share the jewel types). */
export const ANCIENT_EMOTIONS: [string, [string, string, string]][] = [
  ["Ancient Diluted Liquid Ire", ["GlobalPhysicalDamageReductionRatingPercent", "GlobalEnergyShieldPercent", "GlobalEvasionRatingPercent"]],
  ["Ancient Diluted Liquid Guilt", ["FireDamagePercentage", "ColdDamagePercentage", "LightningDamagePercentage"]],
  ["Ancient Diluted Liquid Greed", ["PhysicalDamagePercent", "IncreasedChaosDamage", "ElementalDamagePercent"]],
  ["Ancient Liquid Paranoia", ["AttackDamage", "IncreasedCastSpeed", "IncreasedAttackSpeed"]],
  ["Ancient Liquid Envy", ["LifeCost", "WeaponSpellDamage", "GlobalCooldownRecovery"]],
  ["Ancient Liquid Disgust", ["LifeRegenerationRate", "ManaGainedOnKillPercentage", "MaximumLifeOnKillPercent"]],
  ["Ancient Liquid Despair", ["RageOnHit", "SkillEffectDuration", "AilmentEffect"]],
  ["Ancient Concentrated Liquid Fear", ["CriticalStrikeMultiplier", "CriticalStrikeMultiplier", "CriticalStrikeMultiplier"]],
  ["Ancient Concentrated Liquid Suffering", ["MaximumRage", "AreaOfEffect", "MovementVelocity"]],
  ["Ancient Potent Liquid Melancholy", ["JewelRadiusLargerRadiusTwo", "JewelRadiusLargerRadiusTwo", "JewelRadiusLargerRadiusTwo"]],
];

type Gem = "ruby" | "sapphire" | "emerald" | "diamond";

/** The jewel's colour, and whether it is a Time-Lost one; undefined for other items. */
function jewelOf(baseName: string, data: ModData): { gem: Gem; timeLost: boolean } | undefined {
  const base = data.bases[baseName];
  if (base?.itemClass !== "Jewel") return undefined;
  const timeLost = base.tags.includes("radius_jewel");
  const has = (c: string) => base.tags.includes(timeLost ? `${c}_radius_jewel` : `${c}jewel`);
  const [str, int, dex] = [has("str"), has("int"), has("dex")];
  const gem: Gem = str && int && dex ? "diamond" : str ? "ruby" : int ? "sapphire" : "emerald";
  return { gem, timeLost };
}

interface EmotionOnly {
  emotion: string;
  gems: Gem[];
  kind: Side;
  type: string;
  text: string;
  allows?: Side;
}
const ALL_GEMS: Gem[] = ["ruby", "sapphire", "emerald", "diamond"];
const contempt = (emotion: string): EmotionOnly[] => [
  { emotion, gems: ALL_GEMS, kind: "prefix", type: "EmotionExtraSuffix", text: "+1 Suffix Modifier allowed", allows: "suffix" },
  { emotion, gems: ALL_GEMS, kind: "suffix", type: "EmotionExtraPrefix", text: "+1 Prefix Modifier allowed", allows: "prefix" },
];

/** Modifiers only Potent (and Ancient Potent) Emotions add (poe2db), missing from the mod data. */
const EMOTION_ONLY: Record<"regular" | "timeLost", EmotionOnly[]> = {
  regular: [
    { emotion: "Potent Liquid Melancholy", gems: ["ruby"], kind: "suffix", type: "EmotionDebilitateOnHit", text: "Debilitate Enemies on Hit while you have an Emerald and a Sapphire socketed in your tree" },
    { emotion: "Potent Liquid Melancholy", gems: ["sapphire"], kind: "suffix", type: "EmotionExposureOnHit", text: "Inflict Elemental Exposure on Hit while you have a Ruby and an Emerald socketed in your tree" },
    { emotion: "Potent Liquid Melancholy", gems: ["emerald"], kind: "suffix", type: "EmotionBlindOnHit", text: "Blind Enemies on Hit while you have a Ruby and a Sapphire socketed in your tree" },
    { emotion: "Potent Liquid Ferocity", gems: ALL_GEMS, kind: "prefix", type: "EmotionSuffixEffect", text: "(40-60)% increased Effect of Suffixes" },
    { emotion: "Potent Liquid Ferocity", gems: ALL_GEMS, kind: "suffix", type: "EmotionPrefixEffect", text: "(40-60)% increased Effect of Prefixes" },
    ...contempt("Potent Liquid Contempt"),
  ],
  timeLost: [
    { emotion: "Ancient Potent Liquid Ferocity", gems: ["ruby"], kind: "suffix", type: "EmotionNotableFireResistance", text: "Notable Passive Skills in Radius also grant +(5-7)% to Fire Resistance" },
    { emotion: "Ancient Potent Liquid Ferocity", gems: ["sapphire"], kind: "suffix", type: "EmotionNotableColdResistance", text: "Notable Passive Skills in Radius also grant +(5-7)% to Cold Resistance" },
    { emotion: "Ancient Potent Liquid Ferocity", gems: ["emerald"], kind: "suffix", type: "EmotionNotableLightningResistance", text: "Notable Passive Skills in Radius also grant +(5-7)% to Lightning Resistance" },
    { emotion: "Ancient Potent Liquid Ferocity", gems: ["diamond"], kind: "suffix", type: "EmotionNotableChaosResistance", text: "Notable Passive Skills in Radius also grant +(4-5)% to Chaos Resistance" },
    ...contempt("Ancient Potent Liquid Contempt"),
  ],
};

/** The emotion-only modifiers a jewel can get (source "emotion"; the def's name is the Emotion's). */
function emotionOnlyMods(baseName: string, data: ModData): PoolMod[] {
  const jewel = jewelOf(baseName, data);
  if (!jewel) return [];
  return EMOTION_ONLY[jewel.timeLost ? "timeLost" : "regular"]
    .filter((e) => e.gems.includes(jewel.gem))
    .map((e) => ({
      def: { id: e.type, name: e.emotion, kind: e.kind, domain: "misc", type: e.type, groups: [e.type], level: 1, text: e.text, spawn: [] },
      kind: e.kind,
      tier: 1,
      source: "emotion" as const,
      allows: e.allows,
    }));
}

/** Every Liquid Emotion name, for recipes. */
export const EMOTION_NAMES = [
  ...EMOTIONS.map(([n]) => n),
  ...ANCIENT_EMOTIONS.map(([n]) => n),
  ...new Set([...EMOTION_ONLY.regular, ...EMOTION_ONLY.timeLost].map((e) => e.emotion)),
];

/**
 * What a Liquid Emotion can add on this jewel: its modifier for the jewel's colour (all three on a
 * Diamond, one at random) at the best tier the jewel can roll, or its emotion-only modifiers. Regular
 * Emotions work on regular jewels, Ancient ones on Time-Lost jewels. Empty when it adds nothing here.
 */
export function emotionMods(base: SimBase, data: ModData, emotion: string): PoolMod[] {
  const jewel = jewelOf(base.baseName, data);
  if (!jewel) return [];
  const only = base.pool.filter((m) => m.source === "emotion" && m.def.name === emotion);
  if (only.length) return only;
  const types = (jewel.timeLost ? ANCIENT_EMOTIONS : EMOTIONS).find(([name]) => name === emotion)?.[1];
  if (!types) return [];
  const picked = jewel.gem === "diamond" ? types : [types[["ruby", "sapphire", "emerald"].indexOf(jewel.gem)]];
  const best = (type: string) => base.pool.filter((m) => !m.source && m.weight && m.def.type === type).sort((a, b) => a.tier - b.tier)[0];
  return [...new Set(picked)].map(best).filter((m): m is PoolMod => !!m);
}

/**
 * A Liquid Emotion on a Rare jewel: removes a random modifier (not a Fractured one), then adds a crafted
 * modifier. An Emotion with a prefix and a suffix version (Ferocity, Contempt) is assumed to add the one
 * of the removed modifier's side; otherwise one of `mods` at random (Diamonds), the removal coming from
 * its side when that side is full. Contempt's modifier is also Fractured. Returns the added modifier.
 */
export function applyEmotion(base: SimBase, item: SimItem, mods: PoolMod[], rng: Rng): PoolMod {
  if (item.rarity !== "Rare" || !mods.length || craftedFull(item)) throw new CannotApply("emotion");
  const sided = mods.some((m) => m.kind === "prefix") && mods.some((m) => m.kind === "suffix") && mods.every((m) => m.source === "emotion");
  let mod: PoolMod;
  if (sided) {
    const [gone] = removeRandom(item, rng);
    if (!gone) throw new CannotApply("emotion");
    mod = mods.find((m) => m.kind === gone.mod.kind)!;
  } else {
    mod = mods[Math.floor(rng() * mods.length)];
    if (!free(item, mod.def.groups)) throw new CannotApply("emotion");
    const [gone] = removeRandom(item, rng, used(item, mod.kind) >= cap(base, item, mod.kind) ? mod.kind : undefined);
    if (!gone) throw new CannotApply("emotion");
  }
  if (!free(item, mod.def.groups)) throw new CannotApply("emotion");
  item.mods.push({ mod, crafted: true, fractured: mod.allows ? true : undefined });
  return mod;
}

// ---- Essence of the Abyss: Mark of the Abyssal Lord

export const ABYSS_ESSENCE = "Essence of the Abyss";
const MARK_TYPE = "MarkOfTheAbyssalLord";

const markMod = (side: Side): PoolMod => ({
  def: { id: MARK_TYPE, name: "", kind: side, domain: "item", type: MARK_TYPE, groups: [MARK_TYPE], level: 0, text: "Mark of the Abyssal Lord", spawn: [] },
  kind: side,
  tier: 1,
});

export const isMark = (m: SimMod) => m.mod.def.type === MARK_TYPE;

/** Whether Essence of the Abyss applies to this base. */
export function abyssEssenceFits(base: SimBase, data: ModData): boolean {
  return !!data.essences.find((e) => e.name === ABYSS_ESSENCE)?.targets.some((t) => t.classes.includes(base.itemClass));
}

/**
 * Essence of the Abyss on a Rare item without a Desecrated modifier: a random modifier (Crystallisation
 * omens pick the side) becomes Mark of the Abyssal Lord, a crafted line on the same side. Returns the
 * removed modifier.
 */
export function applyAbyssEssence(item: SimItem, rng: Rng, omens: string[] = []): SimMod {
  if (item.rarity !== "Rare" || craftedFull(item) || item.mods.some((m) => m.desecrated)) throw new CannotApply("essence");
  const [gone] = removeRandom(item, rng, crystallisation(omens));
  if (!gone) throw new CannotApply("essence");
  item.mods.push({ mod: markMod(gone.mod.kind), crafted: true });
  return gone;
}

// ---- Reforging (Conquerors of Wraeclast)

export type ForgeGrade = "normal" | "greater" | "perfect";

/** Reforging material for this base and grade (Crimson Iron, Scarlet Hide…); undefined when none. */
export function reforgeMaterial(base: SimBase, grade: Grade): string | undefined {
  // Any Rare item with a modifier to mark: only the material's name is wanted here.
  const probe: SimItem = { rarity: "Rare", mods: base.pool.filter((m) => !m.source).slice(0, 1).map((mod) => ({ mod })) };
  const out = applyCurrency(toParsedItem(base, probe), STUB, "reforge", grade, { itemClass: base.itemClass, bloodforged: STUB });
  return out.materials?.[0]?.name;
}

/**
 * Forgemarks on the chosen modifiers, then the Reforging Bench: each becomes a random Fractured
 * modifier of the same kind from the item's usual pool (Greater: level 35+, Perfect: level 50+).
 */
export function forgemark(base: SimBase, item: SimItem, marked: SimMod[], grade: ForgeGrade, rng: Rng): void {
  const a = allowed(base, item, "reforge", [], grade);
  if (!a || !marked.length || marked.some((m) => m.fractured)) throw new CannotApply("reforge");
  const kinds = marked.map((m) => m.mod.kind);
  item.mods = item.mods.filter((m) => !marked.includes(m));
  for (const kind of kinds) addRandom(base, item, rng, [kind], a.minLevel, true);
}

/** Upgrading Forgemarks (items of level 35 or less): each marked modifier goes up one tier, Fractured. */
export function upgradeMarks(base: SimBase, item: SimItem, marked: SimMod[]): void {
  if (!allowed(base, item, "reforge", [], "upgrading") || !marked.length || marked.some((m) => m.fractured)) throw new CannotApply("reforge");
  for (const mod of marked) {
    const better = base.pool.find(
      (m) => m.source === mod.mod.source && m.kind === mod.mod.kind && m.def.type === mod.mod.def.type && m.tier === mod.mod.tier - 1,
    );
    if (better) mod.mod = better;
    mod.fractured = true;
  }
}

/** Bloodmark on a suffix: it becomes a random Bloodforged suffix, Fractured (equal chances: weights unknown). */
export function bloodmark(base: SimBase, item: SimItem, suffix: SimMod, rng: Rng): void {
  if (!allowed(base, item, "reforge", [], "bloodmark") || suffix.mod.kind !== "suffix" || suffix.fractured) throw new CannotApply("reforge");
  const families = familiesOf(base.pool.filter((m) => m.source === "bloodforged" && m.kind === "suffix" && free(item, m.def.groups, suffix)));
  if (!families.length) throw new CannotApply("reforge");
  const family = families[Math.floor(rng() * families.length)];
  suffix.mod = family[Math.floor(rng() * family.length)];
  suffix.fractured = true;
}

// ---- Desecration (Abyss)

function familiesOf(mods: PoolMod[]): PoolMod[][] {
  const by = new Map<string, PoolMod[]>();
  for (const m of mods) {
    const key = `${m.source ?? ""}:${m.kind}:${m.def.type}`;
    by.set(key, [...(by.get(key) ?? []), m]);
  }
  return [...by.values()];
}

export type BoneGrade = "gnawed" | "preserved" | "ancient";

/**
 * Abyssal bone on a Rare item, then the Well of Souls. Where the unrevealed modifier goes:
 * - on an item with Mark of the Abyssal Lord: in place of the Mark (no omens can be used then);
 * - on a full item (every affix taken): in place of a random modifier, from the side a
 *   Sinistral/Dextral Necromancy omen names, if any;
 * - otherwise on `side`, which needs room (the caller aims it with a Necromancy omen when needed).
 * The Well offers WELL_OPTIONS random options (regular and Abyssal families, equal chances, since the
 * weights are unknown) and `choose` picks one, or null when none is wanted: Omen of Abyssal Echoes
 * (`echoes`) then rerolls the options once; with still nothing wanted, the first is kept. A lord's
 * omen keeps only that lord's modifiers among the options. An Altered Collarbone (`altered`) offers
 * regular and Otherworldly families instead of Abyssal ones, and takes no lord's omen.
 * Returns the options offered last.
 */
export function desecrate(
  base: SimBase,
  item: SimItem,
  side: Side,
  rng: Rng,
  choose: (options: PoolMod[]) => PoolMod | null,
  omens: string[] = [],
  grade: BoneGrade = "preserved",
  echoes = false,
  altered = false,
): PoolMod[] {
  const mark = item.mods.find(isMark);
  if (mark && omens.length) throw new CannotApply("desecrate");
  if (altered && (grade !== "preserved" || !ALTERED_CLASSES.includes(base.itemClass) || omens.some((o) => LORD_OMENS[o]))) throw new CannotApply("desecrate");
  const special = altered ? "otherworldly" : "desecrated";
  const a = allowed(base, item, "desecrate", omens, grade);
  if (!a) throw new CannotApply("desecrate");
  let landing: Side;
  if (mark) {
    landing = mark.mod.kind;
    item.mods.splice(item.mods.indexOf(mark), 1);
  } else if (isFull(base, item)) {
    const aimed: Side | undefined = has(omens, "Sinistral Necromancy") ? "prefix" : has(omens, "Dextral Necromancy") ? "suffix" : undefined;
    const [gone] = removeRandom(item, rng, aimed);
    if (!gone) throw new CannotApply("desecrate");
    landing = gone.mod.kind;
  } else {
    if (!(side === "prefix" ? a.prefix : a.suffix) || used(item, side) >= cap(base, item, side)) throw new CannotApply("desecrate");
    landing = side;
  }
  const lord = mark ? undefined : omens.map((o) => LORD_OMENS[o]).find(Boolean);
  const candidates = base.pool.filter(
    (m) =>
      m.kind === landing &&
      (m.source === special || (!m.source && m.weight)) &&
      (m.source === special || m.def.level >= a.minLevel) &&
      (!lord || m.def.lord === lord) &&
      free(item, m.def.groups),
  );
  const families = familiesOf(candidates);
  if (!families.length) throw new CannotApply("desecrate");
  const reveal = () => {
    const offered: PoolMod[] = [];
    const left = [...families];
    for (let n = 0; n < WELL_OPTIONS && left.length; n++) {
      const family = left.splice(Math.floor(rng() * left.length), 1)[0];
      offered.push(family[Math.floor(rng() * family.length)]);
    }
    return offered;
  };
  let offered = reveal();
  let picked = choose(offered);
  if (!picked && echoes) {
    offered = reveal();
    picked = choose(offered);
  }
  item.mods.push({ mod: picked ?? offered[0], desecrated: true });
  return offered;
}

export const LORD_OMENS: Record<string, string> = {
  "Omen of the Sovereign": "Ulaman",
  "Omen of the Liege": "Amanamu",
  "Omen of the Blackblooded": "Kurgal",
};

export const ALTERED_COLLARBONE = "Altered Collarbone";
const ALTERED_CLASSES = ["Amulet", "Ring", "Belt"];

/** Abyssal bone to buy for this base and grade (Preserved Rib…), when it can be desecrated; `altered`: the Altered Collarbone. */
export function boneName(base: SimBase, grade: BoneGrade = "preserved", altered = false): string | undefined {
  const name = allowed(base, { rarity: "Rare", mods: [] }, "desecrate", [], grade)?.materials[0];
  if (!altered) return name;
  return name && ALTERED_CLASSES.includes(base.itemClass) ? ALTERED_COLLARBONE : undefined;
}

// ---- Checks against the target

const matches = (m: SimMod, w: WantedMod) =>
  m.mod.kind === w.kind && m.mod.def.type === w.type && m.mod.tier <= w.minTier && (m.mod.source ?? undefined) === (w.source ?? undefined);

export const isGood = (m: SimMod, target: CraftTarget) => target.wanted.some((w) => matches(m, w));
export const satisfies = (m: PoolMod, w: WantedMod) => matches({ mod: m }, w);

export function missing(item: SimItem, target: CraftTarget): WantedMod[] {
  return target.wanted.filter((w) => !item.mods.some((m) => matches(m, w)));
}

export const targetMet = (item: SimItem, target: CraftTarget) => missing(item, target).length === 0;

/** Groups a wanted family uses (all its tiers). */
function wantedGroups(base: SimBase, w: WantedMod): Set<string> {
  return new Set(
    base.pool.filter((m) => m.kind === w.kind && m.def.type === w.type && (m.source ?? undefined) === (w.source ?? undefined)).flatMap((m) => m.def.groups),
  );
}

/** A missing wanted mod can't roll any more: another modifier (or a worse tier of it) holds its group. */
export function blocked(base: SimBase, item: SimItem, w: WantedMod): boolean {
  const groups = wantedGroups(base, w);
  return item.mods.some((m) => m.mod.def.groups.some((g) => groups.has(g)));
}

/** Missing wanted mods on a side, and whether that side can still take them all as the item is. */
export function sideNeeds(base: SimBase, item: SimItem, target: CraftTarget, side: Side) {
  const need = missing(item, target).filter((w) => w.kind === side);
  const room = cap(base, item, side) - used(item, side);
  const stuck = need.some((w) => blocked(base, item, w));
  return { need: need.length, free: room, ok: !stuck && need.length <= room };
}

/** Rare item that can still reach the target by only adding modifiers. */
export function reachableByAdding(base: SimBase, item: SimItem, target: CraftTarget): boolean {
  return sideNeeds(base, item, target, "prefix").ok && sideNeeds(base, item, target, "suffix").ok;
}
