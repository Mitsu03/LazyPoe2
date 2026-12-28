/** Small, reviewed glossary. Do not infer definitions for uncovered terms.
 * Fire: GGG mechanics reference https://www.pathofexile.com/forum/view-thread/11707
 * Only the damage classification is used; the old ailment rules are deliberately excluded.
 */
export const GAME_TERMS: Record<string, string> = {
  "Fire Damage": "Fire is an elemental damage type.",
  "Cold Damage": "Cold is an elemental damage type.",
  "Lightning Damage": "Lightning is an elemental damage type.",
  // Items copied from a French game.
  "Dégâts de feu": "Fire is an elemental damage type.",
  "Dégâts de froid": "Cold is an elemental damage type.",
  "Dégâts de foudre": "Lightning is an elemental damage type.",
  // From a Russian one, in the cases its modifiers use.
  ...Object.fromEntries(["урон", "урона", "урону", "уроном"].flatMap((word) => [
    [`${word} от огня`, "Fire is an elemental damage type."],
    [`${word} от холода`, "Cold is an elemental damage type."],
    [`${word} от молнии`, "Lightning is an elemental damage type."],
  ])),
  // From a Korean one.
  "화염 피해": "Fire is an elemental damage type.",
  "냉기 피해": "Cold is an elemental damage type.",
  "번개 피해": "Lightning is an elemental damage type.",
  // From a Traditional Chinese one.
  "火焰傷害": "Fire is an elemental damage type.",
  "冰冷傷害": "Cold is an elemental damage type.",
  "閃電傷害": "Lightning is an elemental damage type.",
};
const terms = Object.keys(GAME_TERMS).sort((a, b) => b.length - a.length);
// Chinese has no space between words, nor before a number.
const [chinese, spaced] = [true, false].map((han) => terms.filter((term) => /\p{Script=Han}/u.test(term) === han).join("|"));
const pattern = new RegExp(`((?<![\\p{L}\\d_])(?:${spaced})(?![\\p{L}\\d_])|${chinese})`, "giu");
export function gameTermParts(text: string): { text: string; definition?: string }[] {
  return text.split(pattern).filter(Boolean).map(text => ({ text, definition: GAME_TERMS[terms.find(term => term.toLowerCase() === text.toLowerCase()) ?? ""] }));
}
