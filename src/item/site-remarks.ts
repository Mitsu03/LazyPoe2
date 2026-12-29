// The remarks the trade site adds to a stat's text when it lists two of them with the same words:
// "Recover #% of maximum Mana on Kill" and the same with "(Jewel)". No copied item has the remark,
// so it is chosen by what the item is. Read from the site's texts, never listed here: a remark the
// site adds later works with the data of that day. "(Local)" is apart (see trade-site.mjs).

/** What the site can call an item of each category ("weapon.bow"), in the singular. */
const KIND_WORDS: Record<string, string[]> = {
  weapon: ["weapon"],
  armour: ["armour", "armor"],
  accessory: ["accessory", "jewellery", "jewelry"],
  jewel: ["jewel"],
  flask: ["flask"],
  map: ["map", "waystone"],
  sanctum: ["relic"],
};
/** Categories that aren't what their first word says. */
const OWN_WORDS: Record<string, string[]> = { "flask.charm": ["charm"], "map.tablet": ["tablet"], "armour.quiver": ["quiver"] };

/** In small letters and in the singular: "Weapons" → "weapon". */
const word = (text: string) => text.trim().toLowerCase().replace(/(?<=[a-z]{2})s$/, "");
/** "TwoHandSword", "LifeFlask" → "two hand sword", "life flask". */
const className = (itemClass: string) => word(itemClass.replace(/([a-z])([A-Z])/g, "$1 $2"));

/** What a remark can call an item, by its trade category and its class in the mod data. */
export function itemKinds(category: string | undefined, itemClass: string | undefined): Set<string> {
  const [first = "", second = ""] = (category ?? "").split(".");
  const own = OWN_WORDS[category ?? ""] ?? [...(KIND_WORDS[first] ?? []), ...(first === "flask" ? [] : [second])];
  return new Set([...own, ...(itemClass ? [className(itemClass)] : [])].map(word).filter(Boolean));
}

/** Every word that says a kind of item: a remark with one of them is never used for another kind. */
export function everyKind(categories: Record<string, string>): Set<string> {
  return new Set(Object.entries(categories).flatMap(([cls, category]) => [...itemKinds(category, cls)]));
}

/** A key's texts with a remark: "recover #% … (jewel)", and the words of the remark. */
interface Marked { key: string; kinds: string[] }
const REMARK = / \(([^()#\d]+)\)$/;
/** By text without its remark, once per table (the data can be replaced while the app runs). */
const indexes = new WeakMap<object, Map<string, Marked[]>>();
function markedTexts(table: object): Map<string, Marked[]> {
  let index = indexes.get(table);
  if (!index) {
    index = new Map();
    for (const key of Object.keys(table)) {
      const remark = REMARK.exec(key);
      if (!remark) continue;
      const bare = key.slice(0, remark.index);
      const kinds = remark[1]!.split(/,|\/|&| and | or /).map(word).filter(Boolean);
      index.set(bare, [...(index.get(bare) ?? []), { key, kinds }]);
    }
    indexes.set(table, index);
  }
  return index;
}

/**
 * The entries of a table of the site's texts a copied text can be, the right one first: the one with
 * the item's own remark, then the text alone. With neither, a remark that names no kind of item
 * ("(Global)"), when it is the only one.
 */
export function siteKeys(table: object, text: string, kinds: ReadonlySet<string>, everyKind: ReadonlySet<string>): string[] {
  const marked = markedTexts(table).get(text) ?? [];
  const found = marked.filter((m) => m.kinds.some((k) => kinds.has(k))).map((m) => m.key);
  if (Object.prototype.hasOwnProperty.call(table, text)) found.push(text);
  if (found.length) return found;
  const unnamed = marked.filter((m) => !m.kinds.some((k) => everyKind.has(k)));
  return unnamed.length === 1 ? [unnamed[0]!.key] : [];
}
/** Every entry with this text and a remark, whatever the remark. */
export const remarkedKeys = (table: object, text: string): string[] => (markedTexts(table).get(text) ?? []).map((m) => m.key);
