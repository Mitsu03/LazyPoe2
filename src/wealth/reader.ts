// Fixed Currency layout and frame data: upstream MIT notices accompany these files.
import layout from "./currency-layout.json";
import frames from "./frames.json";
import digits from "./digits.json";
import { correlation, extractGlyphs, type ImageData } from "./glyphs";
import { parseCounter, type Count } from "./count";
import { recognizedEmpty } from "./empty";
import { readSmallCount, type SmallReadContext } from "./small-digits";

export interface ReadSlot { slot: string; name: string | null; count: Count; frameScore: number }
const decode = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const templates = Object.entries(digits).map(([name, data]) => [name, decode(data)] as const);
const frame = frames[0]!;
const ring = decode(frame.data);

/** A correlation score is a similarity measure, not a calibrated probability. */
function frameScore(image: ImageData, x: number, y: number, scale: number): number {
  let ab = 0, aa = 0, bb = 0;
  for (let fy = 0; fy < frame.height; fy += 2) for (let fx = 0; fx < frame.width; fx += 2) {
    if (fx >= 12 && fy >= 12 && fx < frame.width - 12 && fy < frame.height - 12) continue;
    // Ignore the corner occupied by the quantity.
    if (fx < 64 && fy < 30) continue;
    const px = Math.round(x + fx * scale), py = Math.round(y + fy * scale);
    if (px < 0 || py < 0 || px >= image.width || py >= image.height) return 0;
    const i = (py * image.width + px) * 4;
    const v = 0.114 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.299 * image.data[i + 2]!;
    const t = ring[fy * frame.width + fx]!;
    ab += v * t; aa += v * v; bb += t * t;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

export function readCurrency(image: ImageData): ReadSlot[] {
  if (![1080, 1440].includes(image.height) || image.width < image.height * 1.5 || image.data.length !== image.width * image.height * 4)
    throw new Error("Unsupported game dimensions: use 1080p or 1440p, at the default UI scale.");
  const scale = image.height / 1440;
  let offset = { x: 0, y: 0, score: 0 };
  for (let oy = -12; oy <= 12; oy += 2) for (let ox = -12; ox <= 12; ox += 2) {
    let score = 0;
    for (const index of [0, 4, 20, 35, 47]) {
      const [dx, dy] = layout.signature[index]!;
      score += frameScore(image, Math.round((layout.origin[0]! + dx!) * scale) + ox,
        Math.round((layout.origin[1]! + dy!) * scale) + oy, scale);
    }
    if (score > offset.score) offset = { x: ox, y: oy, score };
  }
  const positions = layout.signature.map(([dx, dy]) => {
    const x = Math.round((layout.origin[0]! + dx!) * scale) + offset.x;
    const y = Math.round((layout.origin[1]! + dy!) * scale) + offset.y;
    let best = { x, y, score: 0 };
    for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
      const score = frameScore(image, x + ox, y + oy, scale);
      if (score > best.score) best = { x: x + ox, y: y + oy, score };
    }
    return best;
  });
  if (positions.filter(p => p.score >= 0.8).length < positions.length * 0.8)
    throw new Error("Currency tab layout not found. Open the tab in the game, with nothing over it.");
  const small: SmallReadContext = {};
  return layout.signature.map(([dx, dy], index) => {
    const slot = `${dx},${dy}`;
    const name = (layout.slots as Record<string, string>)[slot] ?? null;
    const pos = positions[index]!;
    let count: Count = { kind: "unknown" };
    if (name && pos.score >= 0.8) {
      if (recognizedEmpty(image, slot, pos.x, pos.y)) {
        return { slot, name, count: { kind: "exact", value: 0 } as Count, frameScore: pos.score };
      }
      if (scale === 0.75) {
        count = parseCounter(readSmallCount(image, pos.x + Math.round(8 * scale), pos.y + Math.round(8 * scale), Math.round(64 * scale), Math.round(44 * scale), scale, small));
        return { slot, name, count, frameScore: pos.score };
      }
      const glyphs = extractGlyphs(image, pos.x + Math.round(8 * scale), pos.y + Math.round(8 * scale), Math.round(64 * scale), Math.round(44 * scale), undefined, scale);
      let text = "", rejected = !glyphs.length;
      for (const glyph of glyphs) {
        if (glyph === ".") { text += "."; continue; }
        const ranked = templates.map(([digit, template]) => ({ digit, score: correlation(glyph, template) })).sort((a,b) => b.score-a.score);
        if (ranked[0]!.score < 0.75 || ranked[0]!.score - ranked[1]!.score < 0.06) { rejected = true; break; }
        text += ranked[0]!.digit;
      }
      if (!rejected) count = parseCounter(text);
    }
    return { slot, name, count, frameScore: pos.score };
  }).filter(row => row.name !== null);
}
