// The guided recipes of Advanced Crafting (experimental): from the item as it is, the next thing to
// do, why, and what else is possible. As for Method 1 (craft-method.ts), nothing is remembered and no
// crafting rule is written here: what a method can do comes from the crafting engine. The recipes
// follow a community post, corrected where the game's texts or the engine say otherwise
// (docs/crafting-remaining-mechanics.md).

import { craftMethods, type SimulatedMod } from "./craft-catalogue";
import { ANNUL, craftEngine, EXALTED, graded, LIGHT, outcomeGives, sideOmen, type PlanAction } from "./craft-method";
import { goalChoices, orbLevel, readMods, said, wantedFamily, type Said, type WantedMod } from "./craft-method-goal";
import { RECIPES, recipeProblems, type RecipeGoal } from "./craft-recipes";
import { unrolled } from "./craft-simulation";
import { boneFor, REFORGE_MATERIALS, reforgeSlot } from "./currency";
import { frenchModText, localData, statKey } from "./french";
import { isDesecrated, isFractured, isUnrevealed, maxAffixes, type ParsedItem } from "./parser";
import { findBaseName, type AffixKind, type ModData } from "./possible-mods";
import { utilityData } from "./utility-crafting";

/** Marks the texts shown through t(): i18n-sources.test.ts reads them. */
const say = (text: string) => text;

/** Its risk names modifiers by their index in item.mods. */
export type RecipeAction = PlanAction<number>;
export interface RecipePlan {
  /** guide: something to do. done: only finishing touches are left. restart: this item is lost. stuck: no advice. */
  state: "guide" | "done" | "restart" | "stuck";
  step: number;
  /** Index in item.mods of the modifiers accepted. */
  got: number[];
  /** Still hidden, and those LazyPoe2 can't read: neither accepted nor refused. */
  hidden: number[];
  unread: number[];
  action?: RecipeAction;
  /** Every modifier to mark in the one pass at the Reforging Bench. */
  marks?: number[];
  others: RecipeAction[];
  why: Said[];
  expected?: Said;
  failed?: Said;
}

const ECHOES = "Omen of Abyssal Echoes";
const GREATER_EXALT = "Omen of Greater Exaltation";
const CATALYSING = "Omen of Catalysing Exaltation";
const SIDES = ["prefix", "suffix"] as const;
/** Quality types tried before an Exalted Orb, first wanted first, by the names of the families they help. */
const CATALYST_FOR: Record<AffixKind, [string, RegExp][]> = {
  prefix: [["life", /Life/], ["fire", /^Fire/], ["physical", /^Physical/], ["lightning", /^Lightning/], ["cold", /^Cold/]],
  // Cold is left out: the post avoids it here.
  suffix: [["fire", /^Fire/], ["lightning", /^Lightning/]],
};
/** As in the post: only a few items can have more. */
const FULL_QUALITY = 20;

const CATALYSING_WHY = say("Omen of Catalysing Exaltation consumes the catalyst quality to make modifiers of that type more likely. By how much isn't established.");
const TWO_AT_ONCE = say("Not confirmed: whether the catalyst quality also helps the second modifier Omen of Greater Exaltation adds.");
const PERFECT = say("Better tiers only (level {min} or more), for a higher price. Worth it when the item is already good.");
const PERFECT_LESS = say("Better tiers only (level {min} or more), for a higher price. It can't give {n} of the modifiers still missing.");
const ONE_ACCEPTED = say("A modifier you accept.");
const BAD_LATER = say("Go on: modifiers you don't want can be marked together at the end.");
const FOR_EVER = say("The results are random, Fractured and there for good. A Fractured item can't be marked again: mark all of these now, in one pass.");

/**
 * The game names an Essence's modifier "of the Essence", which the mod data doesn't know: its family
 * and tier are found by its text and range among those the Essences guarantee on this item.
 */
export function withEssenceMods(item: ParsedItem, data: ModData): ParsedItem {
  const choices = goalChoices(item, data);
  const itemClass = data.bases[findBaseName(item, data) ?? ""]?.itemClass;
  if (!choices || !itemClass) return item;
  const local = localData(data, item.language);
  const signature = (lines: string[]) => lines.map((line) => `${statKey(line)}|${unrolled(line).match(/\d+(?:[.,]\d+)?/g)?.join() ?? ""}`).join("\n");
  let found = false;
  const mods = (item.mods as SimulatedMod[]).map((mod) => {
    if (mod.family || !mod.qualifier?.includes("Crafted") || (mod.kind !== "prefix" && mod.kind !== "suffix")) return mod;
    const mine = signature(mod.lines);
    for (const { kind, type, text } of data.essences.flatMap((e) => e.targets.filter((x) => x.classes.includes(itemClass)))) {
      if (kind !== mod.kind || !type || ![text, frenchModText(text, local)].some((x) => signature(x.split("\n")) === mine)) continue;
      found = true;
      // No name: the tier is then read from the text, as for a simulated Essence.
      return { ...mod, name: undefined, family: type, tier: wantedFamily({ kind, type }, choices)?.allTiers.find((x) => x.text === text)?.tier };
    }
    return mod;
  });
  return found ? { ...item, mods } : item;
}

export function planRecipe(copied: ParsedItem, goal: RecipeGoal, data: ModData): RecipePlan {
  const item = withEssenceMods(copied, data);
  const recipe = RECIPES[goal.recipe];
  const plan = (state: RecipePlan["state"], step: number, more: Partial<RecipePlan> = {}): RecipePlan => ({ state, step, got: [], hidden: [], unread: [], others: [], why: [], ...more });
  const problems = recipeProblems(goal, item, data);
  if (problems.length) return plan("stuck", 1, { why: problems });
  const choices = goalChoices(item, data)!;
  const { contextOf, statusOf, outcomeOf } = craftEngine(data);

  // --- What the item has of the goal.
  const mods = readMods(item, data, choices);
  const accepted = (kind: AffixKind, type: string | undefined, tier: number | undefined) => goal.wanted.some((w) => w.kind === kind && w.type === type && tier !== undefined && tier <= w.tier);
  const good = mods.filter((m) => accepted(m.kind, m.family, m.tier));
  const got = good.map((m) => m.index);
  const has = (types: string[]) => good.some((m) => types.includes(m.family!));
  const missing = goal.wanted.filter((w) => !good.some((m) => m.kind === w.kind && m.family === w.type));
  const rest = mods.filter((m) => !good.includes(m));
  const hidden = rest.filter((m) => isUnrevealed(item.mods[m.index]!));
  /** Never called bad: LazyPoe2 can't tell. */
  const unread = rest.filter((m) => !hidden.includes(m) && (!m.family || m.tier === undefined));
  const bad = rest.filter((m) => !hidden.includes(m) && !unread.includes(m));
  const loose = bad.filter((m) => !isFractured(item.mods[m.index]!));
  const coreHeld = recipe.core.every(has);
  const read = { got, hidden: hidden.map((m) => m.index), unread: unread.map((m) => m.index) };

  function act(method: string, omens: string[] = [], more: Partial<RecipeAction> = {}): RecipeAction {
    const outcome = outcomeOf(item, method, omens);
    const slots = (outcome?.removable ?? []).filter((i) => got.includes(i));
    const chance = outcome?.removeChance;
    return { method, omens, ...(slots.length ? { risk: { slots, of: outcome!.removable!.length, chance: chance === undefined ? undefined : Math.min(1, chance * slots.length) } } : {}), ...more };
  }
  const guide = (step: number, action: RecipeAction, more: Partial<RecipePlan>): RecipePlan => plan("guide", step, { ...read, action, ...more });
  const stuck = (step: number): RecipePlan => plan("stuck", step, { ...read, why: [said(say("The recipe has no safe advice for the item as it is now. Go on by hand below: the plan follows as soon as the item changes."))] });
  const count = (list: WantedMod[], method: string, omens: string[] = [], on = item) => list.filter((w) => outcomeGives(outcomeOf(on, method, omens), w)).length;
  /** The grade giving the most of these modifiers, the first of the list on a tie. */
  function widest(list: string[], wanted: WantedMod[]): string | undefined {
    const scores = list.map((name) => count(wanted, name));
    const top = Math.max(...scores);
    return top > 0 ? list[scores.indexOf(top)] : undefined;
  }

  if (item.rarity !== "Rare") return begin();

  // --- Step 1: a Magic item with a good modifier on each side. Step 2: the Essence.
  function begin(): RecipePlan {
    const target = (kind: AffixKind) => {
      const list = goal.wanted.filter((w) => w.kind === kind && !wantedFamily(w, choices)!.abyssal);
      const first = list.filter((w) => recipe.start[kind]?.includes(w.type));
      return first.length ? first : list;
    };
    const startOk = (kind: AffixKind) => {
      const list = target(kind);
      return !list.length || good.some((m) => m.kind === kind && list.some((w) => w.type === m.family));
    };
    const open = SIDES.filter((k) => !startOk(k));
    const wrong = mods.filter((m) => open.includes(m.kind));
    if (item.rarity === "Normal" || (open.length && !wrong.length)) {
      const names = graded(item.rarity === "Normal" ? "Orb of Transmutation" : "Orb of Augmentation");
      const wanted = open.flatMap(target);
      const orb = widest(names, wanted);
      if (!orb) return stuck(1);
      const cheaper = names.slice(names.indexOf(orb) + 1).find((name) => count(wanted, name));
      return guide(1, act(orb), {
        others: cheaper ? [act(cheaper, [], { note: said(say("Cheaper, but it can give lower tiers.")) })] : [],
        why: [
          said(goal.recipe === "ring" ? say("The recipe begins with a Magic ring that has a flat damage prefix and a suffix you accept.")
            : goal.recipe === "helmet" ? say("The recipe begins with a Magic helmet that has flat or % Energy Shield, and a suffix you accept.")
            : say("The recipe begins with a Magic body armour that has % Armour or Evasion, and the suffix that uses it.")),
          said(say("Buying one that already has both can cost less than looking for them: compare the prices first.")),
        ],
        expected: said(ONE_ACCEPTED),
        failed: said(say("Remove the result with an Orb of Annulment and try again, or take another base.")),
      });
    }
    if (open.length) {
      if (wrong.some((m) => isFractured(item.mods[m.index]!)))
        return plan("restart", 1, { ...read, why: [said(say("A Fractured modifier you don't want can't be removed: start again with another base."))] });
      const omens = wrong.length < mods.length ? [sideOmen(wrong[0]!.kind, "Annulment")] : [];
      if (!outcomeOf(item, ANNUL, omens)) return stuck(1);
      return guide(1, act(ANNUL, omens), {
        others: omens.length ? [act(ANNUL, [], { note: said(say("Cheaper, but either modifier can go.")) })] : [],
        why: [said(say("A modifier you don't want takes the place of one the recipe begins with."))],
        expected: said(omens.length ? say("Only the unwanted modifier goes.") : say("A free slot to try again.")),
        failed: said(say("If the wrong modifier goes, look for it again, or take another base.")),
      });
    }
    const essences = craftMethods(data).flatMap(({ name, engine }) => {
      if (engine.by !== "guaranteed" || engine.currency !== "essence" || engine.essence.tier !== "greater") return [];
      const option = outcomeOf(item, name)?.essences?.find((e) => e.kind === "suffix" && e.type);
      const tier = option && wantedFamily({ kind: "suffix", type: option.type! }, choices)?.allTiers.find((x) => x.text === option.text)?.tier;
      return option && accepted("suffix", option.type!, tier) ? [{ name, type: option.type! }] : [];
    });
    const RARITY = "ItemFoundRarityIncrease";
    const place = (type: string) => (type === RARITY ? -1 : goal.wanted.findIndex((w) => w.type === type));
    const [essence, ...otherEssences] = essences.sort((a, b) => place(a.type) - place(b.type));
    if (essence)
      return guide(2, act(essence.name), {
        others: otherEssences.map((e) => act(e.name)),
        why: [
          said(say("A Greater Essence makes the item Rare and always adds the same modifier: a sure suffix.")),
          ...(essence.type === RARITY ? [said(say("Rarity is the one taken here: resistances can still come later."))]
            : has([RARITY]) ? [said(say("The item already has Rarity as a suffix, so a resistance is taken instead."))] : []),
        ],
        expected: said(say("A Rare item with one more suffix you accept.")),
        failed: said(say("Nothing is left to luck here: only the value varies.")),
      });
    const regals = graded("Regal Orb");
    const orb = widest([regals[1]!, regals[2]!, regals[0]!], missing) ?? regals.find((name) => outcomeOf(item, name));
    if (!orb) return stuck(2);
    return guide(2, act(orb), {
      why: [said(say("No Greater Essence gives a suffix you accept on this item: a Regal Orb makes it Rare with a random modifier."))],
      expected: said(ONE_ACCEPTED),
      failed: said(BAD_LATER),
    });
  }

  // --- A Rare item: what is still open.
  const used = (kind: AffixKind) => item.mods.filter((m) => m.kind === kind).length;
  const roomOn = (kind: AffixKind) => used(kind) < maxAffixes(item, kind);
  const other = (kind: AffixKind): AffixKind => (kind === "prefix" ? "suffix" : "prefix");
  const missingOn = (kind: AffixKind) => missing.filter((w) => w.kind === kind);
  // Greater first, as in the post; another grade only when it can't give what is missing.
  const ORBS = [EXALTED[1]!, EXALTED[2]!, EXALTED[0]!];
  /** Sides where an Exalted Orb can still add a modifier missing. */
  const useful = SIDES.filter((k) => roomOn(k) && ORBS.some((orb) => count(missingOn(k), orb)));
  /** Keeps the orb off a side with room where nothing is asked for now. */
  const aim = (kind: AffixKind) => (roomOn(other(kind)) ? [sideOmen(kind, "Exaltation")] : []);
  const twoOmens = useful.length === 2 && ORBS.some((orb) => outcomeOf(item, orb, [GREATER_EXALT])) ? [GREATER_EXALT] : undefined;

  function exalt(step: number, omens: string[], wanted: WantedMod[], more: Partial<RecipePlan> & { why: Said[] }): RecipePlan {
    const orb = ORBS.find((name) => count(wanted, name, omens));
    if (!orb) return stuck(step);
    const [perfect] = EXALTED;
    const n = orb === perfect ? 0 : count(wanted, perfect!, omens);
    const lost = count(wanted, orb, omens) - n;
    const min = orbLevel("exalted", "perfect");
    const better = n ? [act(perfect!, omens, { note: lost > 0 ? said(PERFECT_LESS, { min, n: lost }) : said(PERFECT, { min }) })] : [];
    return guide(step, act(orb, omens), { expected: said(ONE_ACCEPTED), failed: said(BAD_LATER), ...more, others: [...better, ...(more.others ?? [])] });
  }

  const boneKind = boneFor(contextOf(item).itemClass)?.kind;
  /** The bones for one side, when it has a free slot: on a full side, one would replace a modifier. */
  function bones(kind: AffixKind): RecipeAction[] {
    if (!roomOn(kind) || !boneKind) return [];
    const omens = [sideOmen(kind, "Necromancy")];
    return [recipe.bone, recipe.bone === "Ancient" ? "Preserved" : "Ancient"].map((grade) => `${grade} ${boneKind}`)
      .filter((name) => count(missingOn(kind), name, omens))
      .map((name) => act(name, omens, { note: said(name.startsWith("Ancient") ? say("Leaves out the lowest level modifiers, for a higher price.") : say("Cheaper, but it can offer lower level modifiers.")) }));
  }
  function desecrate(kind: AffixKind, step: number): RecipePlan | undefined {
    const [first, ...others] = bones(kind);
    return first && guide(step, { ...first, note: undefined }, {
      others,
      why: [
        said(say("A bone adds a hidden modifier: once it is revealed, you pick among the options offered instead of taking a random one.")),
        said(kind === "prefix" ? say("Omen of Sinistral Necromancy keeps it to the prefixes: without it, a suffix slot could be used.") : say("Omen of Dextral Necromancy keeps it to the suffixes: without it, a prefix slot could be used.")),
      ],
      expected: said(goal.recipe === "ring" || kind === "suffix" ? ONE_ACCEPTED : say("The defence prefix still missing, once revealed.")),
      failed: said(say("An item takes one Desecrated modifier only: if no option suits, pick any and go on.")),
    });
  }
  function reveal(step: number): RecipePlan | undefined {
    const bone = ["Preserved", "Ancient", "Gnawed"].map((grade) => `${grade} ${boneKind}`).find((name) => outcomeOf(item, name)?.hidden);
    if (!bone) return undefined;
    return guide(step, act(bone, [], { reveal: true }), {
      others: outcomeOf(item, bone, [ECHOES]) ? [act(bone, [ECHOES], {
        reveal: true,
        note: said(loose.length ? say("Lets you reroll the options once. The item has modifiers you don't want: weigh the price first.") : say("Lets you reroll the options once. The rest of the item suits you: this is when it is worth the most.")),
      })] : [],
      why: [
        said(say("The Desecrated modifier isn't revealed yet: reveal it at the Well of Souls. No other bone is used.")),
        ...(loose.length ? [said(say("Reveal it before marking anything. Whether an item with a hidden modifier can be marked isn't confirmed, and a bad result can then be marked with the others."))] : []),
      ],
      expected: said(goal.recipe === "ring" ? ONE_ACCEPTED : say("The best defence prefix offered, one the item doesn't have.")),
      failed: said(say("Pick any option: it can be marked with the others at the end.")),
    });
  }

  /** The ring: a catalyst quality, spent by an omen to help a type of modifier, one side at a time. */
  function ringSide(kind: AffixKind): RecipePlan | undefined {
    const omens = aim(kind);
    const orb = ORBS.find((name) => count(missingOn(kind), name, omens));
    if (!orb) return undefined;
    const open = missingOn(kind).filter((w) => outcomeGives(outcomeOf(item, orb, omens), w));
    const [tag] = CATALYST_FOR[kind].find(([, re]) => open.some((w) => re.test(w.type))) ?? [];
    const catalyst = utilityData.catalysts.find((c) => !c.refined && c.tag === tag)?.name;
    const step = kind === "suffix" ? 5 : tag === "life" ? 3 : 4;
    const bone = kind === "suffix" ? bones(kind).slice(0, 1).map((b) => ({ ...b, note: said(say("Instead of the orb: you pick among the options offered, once revealed.")) })) : [];
    const preview = catalyst ? statusOf(item, catalyst)?.preview : undefined;
    const quality = item.quality ?? 0;
    const ready = preview?.eligible === false ? quality > 0 : quality >= FULL_QUALITY && !preview?.replacesQuality;
    if (!catalyst || (!ready && !preview?.eligible)) return exalt(step, omens, open, { others: bone, why: [said(say("There is a free slot for a modifier you accept."))] });
    if (!ready)
      return guide(step, act(catalyst), {
        others: [act(orb, omens, { note: said(say("Without the catalyst: cheaper, but nothing helps the type you want.")) }), ...bone],
        why: [
          said(tag === "life" ? say("Life is the prefix to look for first.") : say("This catalyst suits a modifier still missing on this side.")),
          said(say("Use it until the quality is {n}%: it takes several. The next step spends that quality."), { n: FULL_QUALITY }),
          ...(preview!.replacesQuality ? [said(say("The quality already on the ring is replaced."))] : []),
        ],
        expected: said(say("{n}% quality of this type."), { n: FULL_QUALITY }),
      });
    return exalt(step, [CATALYSING, ...omens], open, {
      others: [
        ...(kind === "prefix" && tag !== "life" && twoOmens ? [act(orb, [CATALYSING, ...twoOmens], { note: said(say("Adds two modifiers with one orb, as in the post.")), unconfirmed: said(TWO_AT_ONCE) })] : []),
        ...bone,
      ],
      why: [
        said(CATALYSING_WHY),
        ...(preview?.unknownQualityType ? [said(say("LazyPoe2 can't read the type of this quality in the game's language: check that it comes from the right catalyst."))] : []),
        ...(omens.length ? [said(kind === "prefix" ? say("Omen of Sinistral Exaltation keeps the orb to the prefixes.") : say("Omen of Dextral Exaltation keeps the orb to the suffixes."))] : []),
      ],
      expected: said(tag === "life" ? say("Life, at a tier you accept. Another prefix you accept is fine too.") : ONE_ACCEPTED),
      failed: said(used(kind) + 1 < maxAffixes(item, kind) ? say("The plan tries again while a slot is free on this side.") : BAD_LATER),
    });
  }

  if (goal.recipe === "ring") {
    const next = reveal(5);
    if (next) return next;
    for (const kind of SIDES) {
      const more = (useful.includes(kind) ? ringSide(kind) : undefined) ?? desecrate(kind, kind === "prefix" ? 4 : 5);
      if (more) return more;
    }
  } else {
    // The body armour is revealed at once, the helmet once the orb has filled it.
    const now = reveal(goal.recipe === "body" ? 3 : 5);
    if (now && (goal.recipe === "body" || !useful.length)) return now;
    const bone = now ? undefined : desecrate("prefix", 3) ?? (useful.includes("suffix") ? undefined : desecrate("suffix", 3));
    if (bone) return bone;
    if (useful.length) {
      const others = now?.action ? [{ ...now.action, note: said(say("Reveal it first instead when a defence prefix is still missing: you then know what is left for the orb to add.")) }] : [];
      return twoOmens
        ? exalt(4, twoOmens, missing, { others, why: [said(say("With Omen of Greater Exaltation, one orb adds two modifiers: both sides still have a free slot."))] })
        : exalt(4, aim(useful[0]!), missingOn(useful[0]!), { others, why: [said(say("There is a free slot for a modifier you accept."))] });
    }
  }

  // --- Nothing more to add: the one pass at the Reforging Bench, if the user wants it.
  const last = recipe.steps;
  const cleared: ParsedItem = { ...item, mods: item.mods.filter((_, i) => !loose.some((m) => m.index === i)) };
  const marks = loose.filter((m) => ORBS.some((orb) => count(missingOn(m.kind), orb, [], cleared))).map((m) => m.index);
  const slot = reforgeSlot(contextOf(item).itemClass);
  const materials = (["greater", "perfect", "normal"] as const)
    .flatMap((grade) => ((slot && REFORGE_MATERIALS[slot][grade]) || []).map((name) => ({ grade, name })))
    .filter(({ name }) => { const outcome = outcomeOf(item, name); return !!outcome && marks.every((i) => outcome.removable?.includes(i)); });
  const light = loose.some((m) => isDesecrated(item.mods[m.index]!)) && outcomeOf(item, ANNUL, [LIGHT])
    ? [act(ANNUL, [LIGHT], { note: said(say("Removes the Desecrated modifier and nothing else: another bone can then be used.")) })] : [];
  const doubts = unread.length ? [said(say("LazyPoe2 can't read {n} of the modifiers: check them yourself."), { n: unread.length })] : [];
  if (marks.length && materials.length) {
    // The user marks only these: no accepted modifier is at risk.
    const mark = (method: string, note?: string): RecipeAction => ({ method, omens: [], count: marks.length, ...(note ? { note: said(note) } : {}) });
    const [material, ...otherMaterials] = materials;
    return guide(last - 1, mark(material!.name), {
      marks,
      others: [...otherMaterials.map(({ grade, name }) => mark(name, grade === "perfect" ? say("Better tiers only, for a higher price.") : say("Cheaper, but it can give low tiers."))), ...light],
      why: [
        said(say("A gamble, and your choice: compare what the item is worth now with the price of the marks. If it suits you as it is, stop here.")),
        said(FOR_EVER),
        ...(coreHeld ? [] : [said(say("The item still misses what the recipe is built around: this is its last chance."))]),
        ...doubts,
      ],
      expected: said(say("Modifiers you accept in place of the marked ones. A marked prefix stays a prefix, a suffix a suffix.")),
      failed: said(say("The item keeps what it got: nothing in the recipe changes a Fractured modifier.")),
    });
  }
  if (!coreHeld && !unread.length)
    return plan("restart", last, {
      ...read, others: light,
      why: [said(goal.recipe === "ring" ? say("The ring has no flat damage or Life you accept, and nothing in the recipe can add one any more.")
        : goal.recipe === "helmet" ? say("The helmet has no Energy Shield prefix you accept, and nothing in the recipe can add one any more.")
        : say("The body armour misses its defence prefix or the suffix that uses it, and nothing in the recipe can add it any more."))],
    });

  // --- The end: the finishing touches the engine allows.
  const finish: RecipeAction[] = [];
  if (goal.recipe === "ring") {
    /** The copy names each modifier's types; a simulated one has none, so its family's name is used. */
    const helps = (tag: string) => good.filter((m) => {
      const { tags } = item.mods[m.index]!;
      return tags.length ? tags.some((x) => x.toLowerCase() === tag) : CATALYST_FOR.prefix.some(([name, re]) => name === tag && re.test(m.family!));
    }).length;
    const [best] = utilityData.catalysts.filter((c) => !c.refined && helps(c.tag) && statusOf(item, c.name)?.preview?.eligible).sort((a, b) => helps(b.tag) - helps(a.tag));
    if (best) finish.push(act(best.name, [], { note: said(say("Raises the values of the modifiers of its type: {n} of yours. It replaces another type of quality."), { n: helps(best.tag) }) }));
  } else {
    if (outcomeOf(item, "Armourer's Scrap")) finish.push(act("Armourer's Scrap", [], { note: said(say("Quality first: it raises the defences, up to 20%.")) }));
    if (item.augmentSockets && statusOf(item, "Iron Rune")?.state !== "no") finish.push(act("Iron Rune", [], { note: said(say("In a socket: more Armour, Evasion and Energy Shield. Greater and Perfect ones give more.")) }));
    const infuser = "Vaal Armourer's Infuser";
    if (statusOf(item, infuser)?.preview?.eligible) finish.push(act(infuser, [], { note: said(say("At the very end only: it goes above the maximum quality, but it can Corrupt the item, which can't be crafted any more after that.")) }));
  }
  return plan("done", last, {
    ...read, others: [...finish, ...light],
    why: [
      said(bad.length ? say("The recipe ends here. Some modifiers aren't ones you asked for, and it has nothing left that would help.") : say("The recipe ends here: it has nothing left to add.")),
      ...doubts,
      ...(finish.length ? [said(say("What is left is optional: compare each price with what it brings."))] : []),
    ],
  });
}
