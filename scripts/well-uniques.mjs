// The unique items revealed at the Well of Souls that have modifiers of their own (Heart of the Well), from
// RePoE's files: each modifier has one range, no tiers, and its text in French and Spanish for the screen read.

const plain = (text) => (text ?? "").replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, "$1");
/** "(10-5)% reduced": the game writes these from the least good value. The lowest first, as everywhere else. */
export const lowestFirst = (text) => text.replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, (all, a, b) => (Number(a) > Number(b) ? `(${b}-${a})` : all));
/** Cut in two in some translations only, where the English text is one line. */
const oneLine = (text) => lowestFirst(plain(text)).replace(/\s*\n\s*/g, " ").trim();

/** The unique, its base, and the tags of its modifiers. */
const ITEMS = [{ name: "Heart of the Well", base: "Diamond", tags: { heart_unique_jewel_prefix: "prefix", heart_unique_jewel_suffix: "suffix" } }];

/**
 * @param mods RePoE's mods.
 * @param local By language ("fr", "es"): { mods, uniques } of RePoE's folder in that language.
 */
export function wellUniques(mods, local = {}) {
  const result = {};
  for (const { name, base, tags } of ITEMS) {
    const found = Object.entries(mods).flatMap(([id, m]) => {
      const own = m.spawn_weights.find((w) => w.tag in tags);
      if (!own || !m.text) return [];
      const texts = Object.entries(local).flatMap(([language, files]) => (files.mods[id]?.text ? [[language, oneLine(files.mods[id].text)]] : []));
      // Weight 0: in the game's files (and poe2db's page), but it can't be offered.
      return [{ id, kind: tags[own.tag], text: oneLine(m.text), ...(own.weight > 0 ? {} : { off: true }), local: Object.fromEntries(texts) }];
    });
    if (!["prefix", "suffix"].every((kind) => found.some((m) => m.kind === kind))) throw new Error(`${name}: no modifiers of both kinds in RePoE`);
    const names = Object.entries(local).flatMap(([language, files]) => {
      const local = Object.values(files.uniques).find((u) => u.id === name)?.name;
      return local ? [[language, local]] : [];
    });
    result[name] = { base, names: Object.fromEntries(names), mods: found };
  }
  return result;
}
