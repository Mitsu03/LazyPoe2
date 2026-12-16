import { describe, expect, it } from "vitest";
import waystone from "./fixtures/rare-waystone.txt?raw";
import waystoneT1 from "./fixtures/rare-waystone-t1.txt?raw";
import rareGloves from "./fixtures/rare-gloves.txt?raw";
import { parseItem } from "./parser";
import modData from "../data/mod-data.json";
import { isMapItem, mapModTexts, mapLines, mapSummary, nextMark, withMark, withProfile } from "./map-check";

const item = parseItem(waystone)!;
const profile = { name: "Ranger", danger: ["players are periodically cursed with elemental weakness"], wanted: ["#% increased monster damage"] };

describe("map check", () => {
  it("knows waystones and tablets, nothing else", () => {
    expect(isMapItem(item)).toBe(true);
    expect(isMapItem(parseItem(rareGloves)!)).toBe(false);
  });

  it("marks each line by its text, numbers aside", () => {
    const lines = mapLines(item, profile);
    expect(lines.map((l) => [l.key, l.mark])).toEqual([
      ["monsters deal #% of damage as extra fire", undefined],
      ["#% increased monster damage", "wanted"],
      ["players are periodically cursed with elemental weakness", "danger"],
      ["monsters have #% increased stun threshold", undefined],
      ["monsters have #% increased ailment threshold", undefined],
    ]);
    expect(lines[0].text).toBe("Monsters deal 22(20-24)% of Damage as Extra Fire");
  });

  it("cycles marks and saves them in the active profile only", () => {
    expect([nextMark(undefined), nextMark("danger"), nextMark("brick"), nextMark("wanted")]).toEqual(["danger", "brick", "wanted", undefined]);
    const key = "monsters deal #% of damage as extra fire";
    const marked = withMark(profile, key, "danger");
    expect(marked.danger).toContain(key);
    expect(withMark(marked, key, "wanted")).toMatchObject({ danger: profile.danger, wanted: [...profile.wanted, key], brick: [] });
    const bricked = withMark(marked, key, "brick");
    expect(bricked).toMatchObject({ danger: profile.danger, brick: [key] });
    expect(mapLines(item, bricked)[0].mark).toBe("brick");
    const other = { name: "Witch", brick: [], danger: [], wanted: [] };
    const check = withProfile({ enabled: true, active: 1, profiles: [profile, other] }, marked);
    expect(check.profiles).toEqual([profile, marked]);
  });

  it("summarises the waystone", () => {
    expect(mapSummary(item)).toEqual([
      { label: "Waystone Tier", value: "15" },
      { label: "Revives Available", value: "0" },
      { label: "Monster Pack Size", value: "+17%" },
      { label: "Magic Monsters", value: "+29%" },
      { label: "Item Rarity", value: "+34%" },
    ]);
  });

  it("lists every waystone and tablet modifier once, with the keys the marks use", () => {
    const all = mapModTexts(modData as never);
    const fire = all.find((m) => m.key === "monsters deal #% of damage as extra fire");
    expect(fire).toEqual({ key: "monsters deal #% of damage as extra fire", text: "Monsters deal #% of Damage as Extra Fire", group: "waystone" });
    expect(all.some((m) => m.group === "tablet")).toBe(true);
    expect(new Set(all.map((m) => m.key)).size).toBe(all.length);
    // Every line of the fixture is in the list: a mark made in the options matches it.
    const keys = new Set(all.map((m) => m.key));
    for (const l of [...mapLines(item, profile), ...mapLines(parseItem(waystoneT1)!, profile)]) expect(keys.has(l.key), l.key).toBe(true);
  });

  it("matches a fixed-value line the game copies with \" — Unscalable Value\"", () => {
    const lines = mapLines(parseItem(waystoneT1)!, { name: "Me", danger: ["players are periodically cursed with temporal chains"], wanted: [] });
    const curse = lines.find((l) => l.key.includes("temporal chains"))!;
    expect(curse).toMatchObject({ text: "Players are periodically Cursed with Temporal Chains", mark: "danger" });
  });

  it("reads the copy's odd formats: negative and reversed ranges, French suffix, reminder lines", () => {
    const text = waystoneT1
      .replace("Monsters are Evasive", "Monsters are Evasive\n(Evasive monsters have more Evasion)")
      .replace("10(10-14)% more Monster Life", "-10(-10--8)% maximum Player Resistances\nPlayers gain 24(24-20)% reduced Flask Charges")
      .replace("Temporal Chains — Unscalable Value", "Temporal Chains — Valeur non modulable");
    const keys = mapLines(parseItem(text)!, profile).map((l) => l.key);
    expect(keys).toContain("#% maximum player resistances");
    expect(keys).toContain("players gain #% reduced flask charges");
    expect(keys).toContain("players are periodically cursed with temporal chains");
    expect(keys.some((k) => k.includes("evasive monsters have"))).toBe(false);
    const listed = new Set(mapModTexts(modData as never).map((m) => m.key));
    for (const k of keys) expect(listed.has(k), k).toBe(true);
  });
});
