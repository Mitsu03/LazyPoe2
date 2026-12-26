/**
 * A trade-site listing's item (the raw fetch answer) as the overlay reads a copied item, to compare
 * the two with the same code. The site adds up the lines of one stat and names the modifiers behind
 * each line: the lines are kept as they are for the values, the modifiers apart for the gear score.
 */
import type { ListingSection } from "./listing-item";
import { classLabel } from "./french";
import { parseItem, type ParsedItem, type ParsedMod } from "./parser";
import type { ModData } from "./possible-mods";
import type { Element } from "./weapon";

export interface ListingCopy {
  /** Its class is the site's word until `listingAsItem`. */
  item: ParsedItem;
  /** Its prefixes and suffixes, each with the first line it is on (section, place in it). */
  affixes: { mod: ParsedMod; section: ListingSection["kind"]; line: number }[];
}

const RARITIES = ["Normal", "Magic", "Rare", "Unique"];
const ELEMENT_TYPES: Record<number, Element> = { 4: "fire", 5: "cold", 6: "lightning" };
const ELEMENTAL_LINE = /^(?:Elemental|Fire|Cold|Lightning) Damage$/;

type Section = { kind: ListingSection["kind"]; raw: any[] };

/** `sections`: the item's modifiers by kind, `plain` and `lines`: the site's texts without its markup. */
export function listingCopy(raw: any, sections: Section[], plain: (s: string) => string, properties: string[]): ListingCopy | undefined {
  const rarity: string | undefined = raw.rarity ?? RARITIES[raw.frameType];
  const base = plain(String(raw.baseType || raw.typeLine || ""));
  if (!base || !rarity || !RARITIES.includes(rarity) || raw.identified === false) return undefined;
  const props: any[] = Array.isArray(raw.properties) ? raw.properties : [];
  const siteClass = props.find((p) => p?.name && !p.values?.length)?.name;
  const item = parseItem([
    `Item Class: ${siteClass ? plain(String(siteClass)) : base}`, `Rarity: ${rarity}`, ...(raw.name ? [plain(String(raw.name))] : []), base,
    "--------", ...properties, "--------", `Item Level: ${raw.ilvl ?? 0}`,
  ].join("\n"));
  if (!item) return undefined;
  item.isAdvancedCopy = true;
  item.corrupted = !!raw.corrupted;
  if (raw.sanctified) item.sanctified = true;
  if (raw.mirrored || raw.duplicated) item.mirrored = true;
  if (Array.isArray(raw.sockets)) item.augmentSockets = raw.sockets.length;
  // The site says which element each hit is, by its colour.
  if (item.weapon) {
    const hits = props.filter((p) => ELEMENTAL_LINE.test(plain(String(p?.name ?? "")))).flatMap((p) => p.values ?? []);
    if (hits.length === item.weapon.elemental.length) item.weapon.elements = hits.map((v: any, i: number) => ELEMENT_TYPES[v?.[1]] ?? item.weapon!.elements[i]);
  }
  const skills = (Array.isArray(raw.grantedSkills) ? raw.grantedSkills : []).flatMap((p: any) => (p?.values ?? []).map((v: any) => `${plain(String(p.name))}: ${plain(String(v?.[0] ?? ""))}`));
  if (skills.length) item.grantedSkills = skills;

  const affixes = new Map<string, ListingCopy["affixes"][number]>();
  for (const { kind, raw: mods } of sections) {
    let line = 0;
    for (const m of mods) {
      const text = typeof m === "string" ? m : m?.description;
      if (typeof text !== "string") continue;
      const lines = plain(text).split("\n");
      const at = line;
      line += lines.length;
      if (kind === "rune" || kind === "enchant") {
        item[kind === "rune" ? "runes" : "enchants"].push(...lines);
        continue;
      }
      const domain: string = kind === "explicit" ? (m.domain ?? "") : kind;
      const qualifier = { fractured: "Fractured", desecrated: "Desecrated", crafted: "Crafted" }[domain];
      const sides = (Array.isArray(m.mods) ? m.mods : []).map((x: any) => ({ x, side: /^([PS])(\d+)/.exec(x?.tier ?? "") }));
      const side = sides.find((s: any) => s.side)?.side;
      item.mods.push({ kind: kind === "implicit" ? "implicit" : rarity === "Unique" ? "unique" : side?.[1] === "S" ? "suffix" : "prefix", qualifier, tags: [], lines });
      if (kind === "implicit") continue;
      for (const { x, side: s } of sides) {
        if (!s) continue;
        const key = `${s[0]} ${x.name}`;
        const known = affixes.get(key);
        if (known) known.mod.lines.push(...lines);
        else affixes.set(key, { mod: { kind: s[1] === "P" ? "prefix" : "suffix", qualifier, name: x.name || undefined, tier: Number(s[2]), tags: [], lines: [...lines] }, section: kind, line: at });
      }
    }
  }
  return { item, affixes: [...affixes.values()] };
}

/** The listed item with its class as the game says it. */
export function listingAsItem(copy: ListingCopy, data: ModData): ParsedItem {
  const base = data.bases[copy.item.baseType];
  return base ? { ...copy.item, itemClass: classLabel(base.itemClass) } : copy.item;
}
