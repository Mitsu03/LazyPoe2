/**
 * A trade-site listing's item (from the fetch answer the price check already has), as lines to
 * show in the overlay: no extra request.
 */
import { listingCopy, type ListingCopy } from "./listing-copy";
import { EXTENDED_VALUES, propertySortKey, statSortKey } from "./listing-sort";

export interface ListingLine {
  text: string;
  /** The modifier's tier as the trade site gives it ("P6", "S3"). */
  tier?: string;
  /** What the trade site sorts the listings by for this line (see listing-sort.ts); none: not clickable. */
  sort?: string;
}

export interface ListingSection {
  kind: "enchant" | "rune" | "implicit" | "fractured" | "explicit" | "desecrated" | "crafted";
  lines: ListingLine[];
}

export interface ListingItem {
  name: string;
  base: string;
  ilvl?: number;
  corrupted: boolean;
  /** Its modifiers are hidden: no gear score. */
  unidentified?: boolean;
  /** "Quality: +12%", "Evasion Rating: 422"… */
  properties: string[];
  /** Each property's sort key, as `sort` on a line. */
  propertySorts: (string | undefined)[];
  /** What the site sorts some properties by (pdps, edps, ev, es), from its answer. */
  sortValues: Partial<Record<string, number>>;
  sections: ListingSection[];
  /** The same item as a copied one, to compare with yours (undefined: unidentified, or not gear). */
  copy?: ListingCopy;
}

/** "[Evasion|Evasion] Rating" → "Evasion Rating", "[Physical] Damage" → "Physical Damage". */
export function plainText(s: string): string {
  return s.replace(/\[([^\]|]*)\|([^\]]*)\]/g, "$2").replace(/\[([^\]]*)\]/g, "$1");
}

const SECTIONS: [ListingSection["kind"], string][] = [
  ["enchant", "enchantMods"],
  ["rune", "runeMods"],
  ["implicit", "implicitMods"],
  ["fractured", "fracturedMods"],
  ["explicit", "explicitMods"],
  ["desecrated", "desecratedMods"],
  ["crafted", "craftedMods"],
];

function modLines(raw: unknown): ListingLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m): ListingLine[] => {
    if (typeof m === "string") return plainText(m).split("\n").map((text) => ({ text }));
    if (!m || typeof m.description !== "string") return [];
    const tier: string | undefined = m.mods?.[0]?.tier || undefined;
    const text = plainText(m.description), sort = statSortKey(m.hash, text);
    return text
      .split("\n")
      .map((line, i) => ({ text: line, ...(i === 0 && tier ? { tier } : {}), ...(sort ? { sort } : {}) }));
  });
}

function property(p: any): { text: string; sort?: string } | undefined {
  const name = plainText(String(p?.name ?? ""));
  const values: string[] = Array.isArray(p?.values) ? p.values.map((v: any) => String(v?.[0] ?? "")) : [];
  if (!name) return undefined;
  // displayMode 3: the values go into the name's {0}, {1}…
  if (/\{\d+\}/.test(name)) return { text: name.replace(/\{(\d+)\}/g, (_, i) => values[Number(i)] ?? "") };
  if (!values.length) return { text: name };
  const sort = propertySortKey(name, values.some((v) => /\d/.test(v)));
  return { text: `${name}: ${values.join(", ")}`, ...(sort ? { sort } : {}) };
}

export function listingItem(item: any): ListingItem | undefined {
  if (!item || typeof item !== "object") return undefined;
  const base = plainText(String(item.typeLine || item.baseType || ""));
  const read = (Array.isArray(item.properties) ? item.properties : []).map(property).filter((x: ReturnType<typeof property>): x is { text: string; sort?: string } => !!x);
  const properties: string[] = read.map((p: { text: string }) => p.text);
  const extended = item.extended && typeof item.extended === "object" ? item.extended : {};
  const sortValues = Object.fromEntries(EXTENDED_VALUES.filter((k) => typeof extended[k] === "number").map((k) => [k, extended[k] as number]));
  const mods = SECTIONS.map(([kind, key]) => ({ kind, raw: Array.isArray(item[key]) ? item[key] : [] }));
  return {
    name: plainText(String(item.name || "")),
    base,
    ilvl: typeof item.ilvl === "number" ? item.ilvl : undefined,
    corrupted: !!item.corrupted,
    ...(item.identified === false ? { unidentified: true } : {}),
    properties,
    propertySorts: read.map((p: { sort?: string }) => p.sort),
    sortValues,
    sections: SECTIONS.map(([kind, key]) => ({ kind, lines: modLines(item[key]) })).filter((s) => s.lines.length),
    copy: listingCopy(item, mods, plainText, properties),
  };
}
