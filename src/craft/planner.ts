// Runs every recipe many times on the target and sums up each one: chance per attempt, materials
// per success and expected cost. Results are repeatable (seeded).

import { weightsEstimated, type ModData } from "../item/possible-mods";
import { BASE_ITEM, recipesFor, type Ledger, type Recipe, type Step } from "./recipes";
import { seededRng } from "./rng";
import { CannotApply, cap, simBase, startSimItem, targetMet, type SimBase } from "./sim";
import type { CraftTarget } from "./target";

export interface PlanMaterial {
  name: string;
  /** Average amount used per finished item (per attempt when no attempt succeeded). */
  amount: number;
  /** Value of one, in the league's primary currency; undefined when unknown. */
  price?: number;
}

export interface PlanResult {
  id: string;
  name: string;
  nameVars?: Record<string, string>;
  steps: Step[];
  /** What the numbers assume where the game's weights are unknown. */
  assumption?: Step;
  trials: number;
  successes: number;
  /** Chance that one attempt (one base) ends with the target, 0 to 1. */
  chance: number;
  materials: PlanMaterial[];
  /** Expected value spent per finished item; undefined without prices or without any success. */
  cost?: number;
  /** Materials without a price (left out of the cost). */
  unpriced: string[];
}

export interface PlanProblem {
  text: string;
  vars?: Record<string, string | number>;
}

export interface Plan {
  results: PlanResult[];
  /** Why the target can't be crafted as asked (empty when it can). */
  problems: PlanProblem[];
  /** The base's weights are estimated from other item classes. */
  estimated: boolean;
  /** Some modifiers have no known weight: they never roll in the simulation. */
  unknownWeights: boolean;
}

export interface PlanOptions {
  /** Attempts per recipe at most. */
  trials?: number;
  /** Time per recipe at most, in milliseconds (fewer attempts then). */
  budgetMs?: number;
  seed?: number;
  /** Value of an item (English name) in the league's primary currency. */
  priceOf?: (name: string) => number | undefined;
  /** Called after each recipe: how many are done, out of how many, and the plan so far. */
  onProgress?: (done: number, total: number, plan: Plan) => void;
}

/** Problems that make the target impossible on this base, whatever the recipe. */
export function targetProblems(target: CraftTarget, base: SimBase | undefined): PlanProblem[] {
  if (!base) return [{ text: "Unknown base: {base}.", vars: { base: target.baseName } }];
  const problems: PlanProblem[] = [];
  if (target.wanted.length === 0) problems.push({ text: "Pick at least one wanted modifier." });
  for (const side of ["prefix", "suffix"] as const) {
    const n = target.wanted.filter((w) => w.kind === side).length;
    const max = base.rareMax + target.wanted.filter((w) => w.source === "emotion" && base.pool.some((m) => m.def.type === w.type && m.allows === side)).length;
    if (n > max) problems.push({ text: side === "prefix" ? "Too many prefixes: {max} at most." : "Too many suffixes: {max} at most.", vars: { max } });
  }
  for (const w of target.wanted) {
    const can = base.pool.some(
      (m) => m.kind === w.kind && m.def.type === w.type && m.tier <= w.minTier && (m.source ?? undefined) === (w.source ?? undefined) && (m.source || m.weight),
    );
    if (!can) problems.push({ text: "A wanted modifier can't roll at that tier on this base at item level {level}: {type}.", vars: { level: base.itemLevel, type: w.type } });
  }
  if (target.wanted.filter((w) => w.source === "desecrated" || w.source === "otherworldly").length > 1)
    problems.push({ text: "Only one Desecrated or Otherworldly modifier per item (one bone)." });
  if (target.wanted.filter((w) => w.source === "essence").length > 1) problems.push({ text: "Only one essence-only modifier per item (one crafted modifier)." });
  if (target.wanted.filter((w) => w.source === "bloodforged").length > 1) problems.push({ text: "Only one Bloodforged modifier per item (one Bloodmark)." });
  if (target.wanted.filter((w) => w.source === "emotion").length > 1) problems.push({ text: "Only one Liquid Emotion-only modifier per jewel (one crafted modifier)." });
  if (target.start) {
    const item = startSimItem(base, target.start);
    if (!item) problems.push({ text: "Your item has a modifier this base can't have at item level {level}: check its modifiers.", vars: { level: base.itemLevel } });
    else {
      for (const side of ["prefix", "suffix"] as const)
        if (item.mods.filter((m) => m.mod.kind === side).length > cap(base, item, side))
          problems.push({ text: side === "prefix" ? "Your item has too many prefixes for its rarity." : "Your item has too many suffixes for its rarity." });
      if (target.wanted.length && targetMet(item, target)) problems.push({ text: "Your item already has every wanted modifier." });
    }
  }
  return problems;
}

function summarise(recipe: Recipe, trials: number, successes: number, ledger: Ledger, priceOf?: PlanOptions["priceOf"]): PlanResult {
  const per = successes || trials;
  const materials: PlanMaterial[] = [...ledger.entries()].map(([name, total]) => ({
    name,
    amount: total / per,
    price: name === BASE_ITEM ? undefined : priceOf?.(name),
  }));
  const unpriced = materials.filter((m) => m.name !== BASE_ITEM && m.price === undefined).map((m) => m.name);
  const priced = priceOf && successes > 0 && materials.some((m) => m.price !== undefined);
  return {
    id: recipe.id,
    name: recipe.name,
    nameVars: recipe.nameVars,
    steps: recipe.steps,
    assumption: recipe.assumption,
    trials,
    successes,
    chance: successes / trials,
    materials,
    cost: priced ? materials.reduce((sum, m) => sum + m.amount * (m.price ?? 0), 0) : undefined,
    unpriced,
  };
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Every recipe on the target. Yields to the interface between recipes (and inside long ones). */
export async function planCraft(target: CraftTarget, data: ModData, options: PlanOptions = {}): Promise<Plan> {
  const { trials = 4000, budgetMs = 600, seed = 1, priceOf, onProgress } = options;
  const base = simBase(target, data);
  const plan: Plan = {
    results: [],
    problems: targetProblems(target, base),
    estimated: weightsEstimated(target.baseName, data),
    unknownWeights: base?.unknownWeights ?? false,
  };
  if (!base || plan.problems.length) return plan;
  const recipes = recipesFor(target, base, data);
  onProgress?.(0, recipes.length, plan);
  if (!recipes.length) plan.problems.push({ text: "No known recipe can add these modifiers on this item (it can't be desecrated or marked)." });
  for (const [index, recipe] of recipes.entries()) {
    const rng = seededRng(seed + index * 7919);
    const ledger: Ledger = new Map();
    const start = now();
    let done = 0;
    let successes = 0;
    while (done < trials && (done < 200 || now() - start < budgetMs)) {
      try {
        if (recipe.run(rng, ledger)) successes++;
      } catch (e) {
        if (!(e instanceof CannotApply)) throw e;
      }
      done++;
      if (done % 500 === 0) await yieldToUi();
    }
    plan.results.push(summarise(recipe, done, successes, ledger, priceOf));
    onProgress?.(index + 1, recipes.length, plan);
    await yieldToUi();
  }
  return plan;
}

export type SortBy = "cost" | "chance";

/** Best first: cheapest (no cost = last), or most likely. Methods that never succeeded go last. */
export function sortResults(results: PlanResult[], by: SortBy): PlanResult[] {
  return [...results].sort((a, b) => {
    if (!a.successes !== !b.successes) return a.successes ? -1 : 1;
    if (by === "cost") {
      if (a.cost === undefined || b.cost === undefined) {
        if (a.cost !== b.cost) return a.cost === undefined ? 1 : -1;
      } else if (a.cost !== b.cost) return a.cost - b.cost;
    }
    return b.chance - a.chance;
  });
}
