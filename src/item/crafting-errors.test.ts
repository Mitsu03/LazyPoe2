// The crafting errors found by reading the code in December 2026, each with the case that showed it.
import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import magicSword from "./fixtures/magic-sword.txt?raw";
import { craftContext, craftMethods, freeSlots, methodOmens, methodStatus } from "./craft-catalogue";
import { activeOmens, newSession, startCraft, type CraftStage, type CraftState } from "./craft-simulation";
import { applyCurrency, omenIdle, omensClash, omensFor, toggledOmens, type CurrencyId, type Grade } from "./currency";
import { affixSlots, parseItem, type ParsedItem, type ParsedMod } from "./parser";
import { possibleMods, type ModData } from "./possible-mods";

const data = modData as unknown as ModData;
const methods = craftMethods(data);
const method = (name: string) => methods.find((m) => m.name === name)!;
const gloves = parseItem(rareGloves)!;
const mod = (kind: "prefix" | "suffix" | "implicit", line: string, qualifier?: string): ParsedMod => ({ kind, qualifier, tags: [], lines: [line] });
const item = (cls: string, base: string, mods: ParsedMod[], extra: Partial<ParsedItem> = {}): ParsedItem => ({
  ...parseItem(`Item Class: ${cls}\nRarity: Rare\nDusk Shard\n${base}\n--------\nItem Level: 80`)!, isAdvancedCopy: true, mods, ...extra,
});
const jewel = (mods: ParsedMod[], extra: Partial<ParsedItem> = {}) => item("Jewels", "Emerald", mods, extra);
const stateOf = (x: ParsedItem): CraftState => newSession(x).start;
const start = (name: string, state: CraftState, omens: string[] = []): CraftStage => {
  const ctx = craftContext(state.item, data, omens, state.assumptions);
  return startCraft(method(name), methodStatus(method(name), ctx), ctx, state);
};
const apply = (x: ParsedItem, id: CurrencyId, omens: string[] = [], grade: Grade = "normal") =>
  applyCurrency(x, possibleMods(x, data)!, id, grade, craftContext(x, data, omens).currency);
const HIDDEN_PREFIX = mod("prefix", "Desecrated Prefix", "Desecrated");
const HIDDEN_SUFFIX = mod("suffix", "Desecrated Suffix", "Desecrated");

describe("Omen of Catalysing Exaltation: catalyst quality only", () => {
  const OMEN = "Omen of Catalysing Exaltation";
  const life = mod("prefix", "+50(40-59) to maximum Life");
  it("is offered on rings, amulets and jewels, not on armour or weapons", () => {
    for (const cls of ["Ring", "Amulet", "Jewel"]) expect(omensFor("exalted", cls).map((o) => o.name)).toContain(OMEN);
    for (const cls of ["Gloves", "Body Armour", "Belt", "Bow"]) expect(omensFor("exalted", cls).map((o) => o.name)).not.toContain(OMEN);
  });
  it("leaves the ordinary quality of an armour piece alone, and isn't charged", () => {
    const stage = start("Exalted Orb", stateOf({ ...gloves, quality: 20, mods: gloves.mods.slice(0, 2) }), [OMEN]);
    if (stage.type !== "family") throw new Error(stage.type);
    const f = [...stage.prefixes, ...stage.suffixes][0]!;
    const end = stage.next(f, f.tiers[0]!);
    expect(end).toMatchObject({ type: "done", state: { item: { quality: 20 } }, materials: [{ name: "Exalted Orb", count: 1 }] });
  });
  it("consumes the catalyst quality of a ring; does nothing on one that has none", () => {
    const ring = item("Rings", "Sapphire Ring", [life], { quality: 12, qualityType: "Life Modifiers" });
    const stage = start("Exalted Orb", stateOf(ring), [OMEN]);
    if (stage.type !== "family") throw new Error(stage.type);
    const f = stage.suffixes[0]!;
    const end = stage.next(f, f.tiers[0]!);
    if (end.type !== "done") throw new Error(end.type);
    expect([end.state.item.quality, end.state.item.qualityType]).toEqual([undefined, undefined]);
    expect(end.materials.map((m) => m.name)).toEqual(["Exalted Orb", OMEN]);
    expect(omenIdle("exalted", OMEN, ring)).toBeUndefined();
    const plain = { ...ring, quality: undefined, qualityType: undefined };
    expect(omenIdle("exalted", OMEN, plain)).toMatch(/catalyst quality/);
    expect(activeOmens(method("Exalted Orb"), craftContext(plain, data, [OMEN]))).toEqual([]);
    expect(apply(plain, "exalted", [OMEN]).note).toBeUndefined();
  });
  it("reads the catalyst quality of a Spanish copy", () => {
    const es = parseItem("Clase de objeto: Anillos\nRareza: Raro\nX\nY\n--------\nCalidad (Modificadores de vida): +12% (augmented)\n--------\nNivel de objeto: 80")!;
    expect([es.quality, es.qualityType]).toEqual([12, "Modificadores de vida"]);
  });
});

describe("Omen of Putrefaction: revealing on a Corrupted item", () => {
  const corrupted = { ...gloves, corrupted: true, mods: [HIDDEN_PREFIX, HIDDEN_PREFIX, HIDDEN_SUFFIX] };
  it("each hidden modifier is revealed, one after another, in its own place", () => {
    let state = stateOf(corrupted);
    for (let left = 3; left > 0; left--) {
      let stage = start("Preserved Rib", state);
      if (left > 1) {
        if (stage.type !== "mods") throw new Error(stage.type);
        expect(stage.options.filter((o) => !o.blocked)).toHaveLength(left);
        const last = stage.options.filter((o) => !o.blocked).pop()!;
        const kind = state.item.mods[last.index]!.kind;
        stage = stage.next([last.index]);
        expect(stage.type === "family" && (kind === "prefix" ? stage.suffixes : stage.prefixes)).toEqual([]);
      }
      if (stage.type !== "family") throw new Error(stage.type === "blocked" ? stage.reason : stage.type);
      const f = [...stage.prefixes, ...stage.suffixes][0]!;
      const end = stage.next(f, f.tiers[0]!);
      if (end.type !== "done") throw new Error(end.type);
      expect(end.materials).toEqual([]);
      state = end.state;
      expect(state.item.mods.map((m) => m.kind)).toEqual(["prefix", "prefix", "suffix"]);
      expect(state.item.corrupted).toBe(true);
    }
    // All revealed: a new bone stays refused.
    expect(start("Preserved Rib", state)).toMatchObject({ type: "blocked", reason: "Corrupted items can't be modified." });
  });
  it("offers both sides in the simple view, and nothing else works on the item", () => {
    const o = apply(corrupted, "desecrate", [], "preserved");
    expect(o.error).toBeUndefined();
    expect([!!o.prefixes?.length, !!o.suffixes?.length, o.bone]).toEqual([true, true, undefined]);
    expect(apply(corrupted, "exalted").error).toBe("Corrupted items can't be modified.");
    expect(apply({ ...gloves, corrupted: true }, "desecrate", [], "preserved").error).toBe("Corrupted items can't be modified.");
  });
  it("knows a hidden modifier of a Spanish copy", () => {
    const es = { ...gloves, language: "es" as const, mods: [mod("suffix", "Modificador de sufijo sin revelar")] };
    expect(apply(es, "desecrate", [], "preserved").suffixes?.length).toBeGreaterThan(0);
  });
});

describe("+1 Prefix / Suffix Modifier allowed: a limit for each side", () => {
  const plus = (side: "Prefix" | "Suffix") => mod(side === "Prefix" ? "suffix" : "prefix", `+1 ${side} Modifier allowed`, "Crafted");
  const p = mod("prefix", "x"), s = mod("suffix", "y");
  it("counts on its own side only, in the three languages, and a minus counts too", () => {
    expect(affixSlots(jewel([p, s, plus("Prefix")]))).toEqual({ prefixes: { used: 1, max: 3 }, suffixes: { used: 2, max: 2 } });
    expect(affixSlots(jewel([p, plus("Suffix")])).suffixes.max).toBe(3);
    expect(affixSlots(jewel([mod("suffix", "+1 modificateur préfixe autorisé")])).prefixes.max).toBe(3);
    expect(affixSlots(jewel([mod("prefix", "+1 modificador de sufijo permitido")])).suffixes.max).toBe(3);
    expect(affixSlots(item("Amulets", "Gold Amulet", [mod("implicit", "-1 Suffix Modifier allowed")]))).toMatchObject({ prefixes: { max: 3 }, suffixes: { max: 2 } });
    expect(freeSlots(craftContext(jewel([p, s, plus("Prefix")]), data), "prefix")).toBe(2);
  });
  it("Exalted Orb and bones follow each side's limit", () => {
    const x = jewel([p, p, s, plus("Prefix")]);
    expect([!!apply(x, "exalted").prefixes, apply(x, "exalted").suffixes]).toEqual([true, null]);
    expect(apply(jewel([p, p, p, s, plus("Prefix")]), "exalted").error).toBe("No free affix: 3 prefixes and 2 suffixes at most.");
    expect(apply(x, "desecrate", [], "preserved").removable).toBeUndefined();
    expect(apply(jewel([p, p, p, s, plus("Prefix")]), "desecrate", [], "preserved").removable).toHaveLength(5);
  });
  it("the simulation goes on after the modifier is added, with the new limit", () => {
    const m = methods.find((x) => x.engine.by === "guaranteed" && x.engine.essence.targets.some((t) => /\+1 Prefix Modifier allowed/.test(t.text)))!;
    let stage = start(m.name, stateOf(jewel([p, s])));
    if (stage.type === "text") stage = stage.next(stage.options.findIndex((o) => /\+1 Prefix/.test(o.text)));
    if (stage.type !== "mods") throw new Error(stage.type);
    const end = stage.next([1]);
    if (end.type !== "done") throw new Error(end.type);
    expect(end.state.stopped).toBeUndefined();
    expect(affixSlots(end.state.item).prefixes).toEqual({ used: 1, max: 3 });
    expect(start("Exalted Orb", end.state)).toMatchObject({ type: "family" });
  });
  it("stops when the modifier goes and leaves one side over its limit", () => {
    const stage = start("Orb of Annulment", stateOf(jewel([p, p, p, plus("Prefix")])));
    if (stage.type !== "mods") throw new Error(stage.type);
    expect(stage.next([3])).toMatchObject({ type: "done", state: { stopped: expect.stringMatching(/more prefixes or suffixes/) } });
    const kept = stage.next([0]);
    expect(kept.type === "done" && [kept.state.stopped, affixSlots(kept.state.item).prefixes]).toEqual([undefined, { used: 2, max: 3 }]);
  });
});

describe("omens: contradictory ones, and only the ones that work are charged", () => {
  it("choosing one takes its opposite away", () => {
    expect(toggledOmens(["Omen of Sinistral Erasure", "Omen of Whittling"], "Omen of Dextral Erasure")).toEqual(["Omen of Whittling", "Omen of Dextral Erasure"]);
    expect(toggledOmens(["Omen of Whittling"], "Omen of Whittling")).toEqual([]);
    expect(omensClash("Omen of the Sovereign", "Omen of the Liege")).toBe(true);
    expect(omensClash("Omen of the Blessed", "Omen of Sanctification")).toBe(true);
    // Two different currencies: nothing to choose between.
    expect(omensClash("Omen of Sinistral Exaltation", "Omen of Dextral Erasure")).toBe(false);
    for (const m of methods)
      for (const { name } of methodOmens(m)) {
        const other = name.includes("Sinistral") ? name.replace("Sinistral", "Dextral") : name.replace("Dextral", "Sinistral");
        expect([name, omensClash(name, other)]).toEqual([name, name !== other]);
      }
  });
  it("Omen of the Blessed needs an implicit modifier with a value to reroll", () => {
    const fixed = item("Rings", "Sapphire Ring", [mod("implicit", "Grants something"), mod("prefix", "+50(40-59) to maximum Life")]);
    expect(apply(fixed, "divine", ["Omen of the Blessed"]).error).toBe("No implicit modifier with a value to reroll.");
    expect(apply({ ...fixed, mods: [mod("implicit", "+25(20-30)% to Cold Resistance")] }, "divine", ["Omen of the Blessed"]).error).toBeUndefined();
    // Rerolled in an earlier step: still a range.
    expect(apply({ ...fixed, mods: [mod("implicit", "+(20-30)% to Cold Resistance")] }, "divine", ["Omen of the Blessed"]).error).toBeUndefined();
    expect(apply(fixed, "divine").error).toBeUndefined();
  });
  it("Sanctification only takes effect on a Rare item", () => {
    const sword = parseItem(magicSword)!;
    expect(activeOmens(method("Divine Orb"), craftContext(sword, data, ["Omen of Sanctification"]))).toEqual([]);
    expect(activeOmens(method("Divine Orb"), craftContext(gloves, data, ["Omen of Sanctification"]))).toHaveLength(1);
  });
  it("a reveal charges Omen of Abyssal Echoes only", () => {
    const hidden = { ...gloves, mods: [HIDDEN_PREFIX] };
    const omens = ["Omen of Dextral Necromancy", "Omen of Abyssal Echoes", "Omen of Putrefaction"];
    const stage = start("Preserved Rib", stateOf(hidden), omens);
    if (stage.type !== "family") throw new Error(stage.type);
    const f = stage.prefixes[0]!;
    expect(stage.next(f, f.tiers[0]!)).toMatchObject({ type: "done", materials: [{ name: "Omen of Abyssal Echoes", count: 1 }] });
    expect(apply(hidden, "desecrate", omens, "preserved").note).toMatch(/reroll the options once/);
  });
  it("Omen of Light with a side: a Desecrated modifier of that side", () => {
    const x = { ...gloves, mods: gloves.mods.map((m, i) => (i === 4 ? { ...m, qualifier: "Desecrated" } : m)) };
    expect(apply(x, "annul", ["Omen of Light", "Omen of Dextral Annulment"]).removable).toEqual([4]);
    expect(apply(x, "annul", ["Omen of Light", "Omen of Sinistral Annulment"]).error).toMatch(/Desecrated/);
  });
});

describe("Perfect and Corrupted Essences: no chance when some removals leave no room", () => {
  const essence = method("Perfect Essence of Battle");
  const one = (x: ParsedItem, omens: string[] = []) => methodStatus(essence, craftContext(x, data, omens)).outcome!;
  const dagger = (suffixes: number) => item("Daggers", "Charged Dirk", [mod("prefix", "a"), ...Array.from({ length: suffixes }, () => mod("suffix", "b"))]);
  it("says so in the engine both views use", () => {
    expect(one(dagger(2))).toMatchObject({ removable: [0, 1, 2], removeChance: 1 / 3 });
    const full = one(dagger(3));
    expect([full.removable, full.removeChance]).toEqual([[1, 2, 3], undefined]);
    expect(full.removal).toMatch(/aren't established/);
    expect(full.removal).not.toMatch(/%/);
    expect(one(dagger(3), ["Omen of Dextral Crystallisation"])).toMatchObject({ removable: [1, 2, 3], removeChance: 1 / 3 });
  });
  it("every essence of the item at once: a chance only when it holds for each", () => {
    expect(apply(dagger(3), "essence").removeChance).toBeUndefined();
    expect(apply({ ...gloves, mods: [gloves.mods[0]!, gloves.mods[3]!] }, "essence").essences!.length).toBeGreaterThan(1);
  });
});

it("Raw Bloodstone asks for a Rare jewel; the other materials still take a Magic item", () => {
  const magic = jewel([mod("prefix", "x")], { rarity: "Magic", name: undefined });
  expect(apply(magic, "reforge").error).toBe("Needs a Rare item.");
  expect(apply({ ...magic, rarity: "Rare" }, "reforge").error).toBeUndefined();
  expect(apply(parseItem(magicSword)!, "reforge").error).toBeUndefined();
});

describe("nothing that can be removed: refused, never a chance divided by zero", () => {
  const fractured = { ...gloves, mods: gloves.mods.map((m) => ({ ...m, qualifier: "Fractured" })) };
  it.each([["chaos", []], ["chaos", ["Omen of Whittling"]], ["chaos", ["Omen of Dextral Erasure"]], ["annul", []], ["essence", []], ["desecrate", []]] as [CurrencyId, string[]][])("%s %s", (id, omens) => {
    const o = apply(fractured, id, omens, id === "desecrate" ? "preserved" : "normal");
    expect(o.error).toMatch(/Fractured/);
  });
  it("an item without any modifier", () => {
    expect(apply({ ...gloves, mods: [] }, "chaos").error).toBe("No modifier to remove.");
    expect(apply({ ...gloves, mods: [] }, "chaos", ["Omen of Whittling"]).error).toBe("No modifier to remove.");
  });
  it("every chance given is a real one", () => {
    for (const x of [gloves, fractured, { ...gloves, mods: [] }, jewel([]), parseItem(magicSword)!])
      for (const m of methods) {
        const { outcome } = methodStatus(m, craftContext(x, data));
        for (const c of [outcome?.removeChance, outcome?.fractureChance]) if (c !== undefined) expect([m.name, c > 0 && c <= 1]).toEqual([m.name, true]);
      }
  }, 60_000);
});

describe("a guaranteed modifier and one of its family already on the item", () => {
  const magic = (cls: string, base: string, mods: ParsedMod[]) => item(cls, base, mods, { rarity: "Magic", name: undefined, baseType: base });
  const named = (kind: "prefix" | "suffix", type: string, qualifier?: string): ParsedMod => {
    const def = data.mods.find((m) => m.type === type && m.kind === kind)!;
    return { ...mod(kind, def.text, qualifier), name: def.name };
  };
  const SAME = "The item already has a modifier of the guaranteed one's family.";
  const state = (x: ParsedItem, name: string) => { const s = methodStatus(method(name), craftContext(x, data)); return [s.state, s.reason]; };
  const opulence = ["Lesser Essence of Opulence", "Essence of Opulence", "Greater Essence of Opulence"];

  it("a magic ring with an item rarity suffix refuses Opulence; the prefix is another family", () => {
    const suffix = magic("Rings", "Gold Ring", [named("suffix", "ItemFoundRarityIncrease")]);
    const prefix = magic("Rings", "Gold Ring", [named("prefix", "ItemFoundRarityIncreasePrefix")]);
    const other = magic("Rings", "Gold Ring", [named("prefix", "IncreasedLife")]);
    for (const name of opulence) {
      expect(state(suffix, name), name).toEqual(["no", SAME]);
      expect(state(prefix, name), name).toEqual(["yes", undefined]);
      expect(state(other, name), name).toEqual(["yes", undefined]);
    }
    // The currency bar: the other essences of the item stay.
    const listed = (x: ParsedItem) => apply(x, "essence").essences!.map((e) => e.name);
    expect(listed(other)).toEqual(expect.arrayContaining(opulence));
    expect(listed(suffix).filter((n) => /Opulence/.test(n))).toEqual([]);
    expect(listed(suffix)).toContain("Essence of the Body");
    expect(listed(other).filter((n) => /of the Body/.test(n))).toEqual([]);
  });
  it("neither the base's implicit nor a modifier the data doesn't name counts", () => {
    const implicit = magic("Rings", "Gold Ring", [mod("implicit", "15(6-15)% increased Rarity of Items found")]);
    const unknown = magic("Rings", "Gold Ring", [{ ...mod("suffix", "12% increased Rarity of Items found"), name: "of Something New" }]);
    for (const x of [implicit, unknown]) expect(state(x, "Greater Essence of Opulence")).toEqual(["yes", undefined]);
  });
  it("every Lesser, normal and Greater essence, on each kind of item it is for", () => {
    let tried = 0;
    const bases = new Map<string, string | undefined>();
    for (const e of data.essences.filter((e) => ["lesser", "normal", "greater"].includes(e.tier) && (e.category ?? "essence") === "essence"))
      for (const target of e.targets) {
        if (!target.type || !target.kind) continue;
        for (const cls of target.classes) {
          // Lesser, normal and Greater share their kinds of item: each family is looked for once.
          const key = `${cls} ${target.kind} ${target.type}`;
          if (!bases.has(key)) bases.set(key, Object.keys(data.bases).find((b) => data.bases[b]!.itemClass === cls && possibleMods({ ...magic("Rings", b, []), itemLevel: 100 }, data)?.[target.kind === "prefix" ? "prefixes" : "suffixes"].some((f) => f.type === target.type)));
          const base = bases.get(key);
          if (!base) continue;
          tried++;
          expect(state(magic("Rings", base, [named(target.kind, target.type)]), e.name), `${e.name} ${base}`).toEqual(["no", SAME]);
          expect(state(magic("Rings", base, []), e.name)[0], `${e.name} ${base}`).toBe("yes");
        }
      }
    expect(tried).toBeGreaterThan(200);
  }, 60_000);
  it("on a rare item, only when it can't be the one removed", () => {
    const name = "Essence of Hysteria", base = Object.keys(data.bases).find((b) => data.bases[b]!.itemClass === "Boots")!;
    const x = (qualifier?: string) => item("Boots", base, [named("prefix", "MovementVelocity", qualifier), named("prefix", "IncreasedMana")]);
    expect(state(x("Fractured"), name)).toEqual(["no", SAME]);
    expect(state(x(), name)[0]).toBe("yes");
  });
});
