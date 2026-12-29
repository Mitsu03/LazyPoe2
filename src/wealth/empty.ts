// Public reference images at the pinned upstream revision; MIT notices accompany this data.
// Match the whole grey placeholder, including the counter area. Darkness alone is insufficient.
import references from "./empty-templates.json";
import drawings from "./empty-pictures.json";
import type { ImageData } from "./glyphs";
const templates = references.map(t => ({ ...t, pixels: Uint8Array.from(atob(t.data), c => c.charCodeAt(0)) }));
export function recognizedEmpty(image: ImageData, slot: string, x: number, y: number): boolean {
  // The image can be only the left part of the game window.
  const height = (image.game ?? image).height, scale = height / 1440;
  for (const ref of templates) {
    if (ref.slot !== slot || ref.height !== height) continue;
    for (let oy=-16; oy<=16; oy++) for (let ox=-16; ox<=16; ox++) {
      let index=0, difference=0, failed=false;
      for (let yy=8; yy<84 && !failed; yy+=4) for (let xx=8; xx<84; xx+=4) {
        const px=x+ox+Math.round(xx*scale), py=y+oy+Math.round(yy*scale);
        if (px<0 || py<0 || px>=image.width || py>=image.height) { failed=true; break; }
        const i=(py*image.width+px)*4;
        for (let c=0;c<3;c++) {
          const delta=Math.abs(image.data[i+c]! - ref.pixels[index++]!);
          difference+=delta;
          if (delta>12 || difference>3*index) { failed=true; break; }
        }
        if (failed) break;
      }
      if (!failed && index===ref.pixels.length) return true;
    }
  }
  return false;
}

// A second way, for any window height: an empty slot is a grey picture on the tab's
// neutral stone, where a filled one is a coloured item on deep blue with a white count. Every sign has
// to be there (and no digit, even a dim one: digitLikeness in tall-digits.ts), each measured against the rest of the same tab, so that a darker or brighter image
// changes nothing. A doubt leaves the slot unknown: a false zero is worse.

/** Counts that must be read in the tab before a missing one means anything. */
const MIN_READ = 8;
/** Brightest point of the cell, over the white of the tab's counts. Real captures, empty: 0.44 at most; filled: 0.99 or more. */
const MAX_WHITE = 0.5;
/** Blue's share of the background, just inside the frame. Real captures, empty: 0.34 at most; filled: 0.40 or more. */
const MAX_BLUE = 0.36;
/** The picture stands out from its background by this share of the white: an even area shows nothing. */
const MIN_PICTURE = 0.08;
/** The frame's brightness over the tab's other frames': a shade over the cell would lower it. Real captures: 0.7 to 1.4. */
const FRAME_RANGE = [0.75, 1.5] as const;

export interface Cell { slot: string; x: number; y: number; /** Its count was read, and isn't zero. */ counted: boolean; /** Nothing was read, and its frame is there. */ candidate: boolean }

/** 19 by 19 averages of 4 by 4 pixels at 1440, from (8, 8) in the cell, in grey. */
const SIDE = 19;
const pictures = new Map(Object.entries(drawings).map(([slot, data]) => [slot, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
/** Lowest match with the slot's own picture; for a slot never seen empty, with another slot's: they share
 * the stone and its shading. Real captures: 0.80 or more with its own; other parts of the screen, one picture tried, 0.72 at most. */
const MIN_MATCH = 0.78;

/** Correlation with a picture, but for the count's corner and the "II" or "III" of some items. */
function match(seen: Float64Array, picture: Uint8Array): number {
  let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    if ((i < 14 && j < 7) || (i > 12 && j > 13)) continue;
    const u = seen[j * SIDE + i]!, v = picture[j * SIDE + i]!;
    n++; a += u; b += v; aa += u * u; bb += v * v; ab += u * v;
  }
  const va = aa - (a * a) / n, vb = bb - (b * b) / n;
  return va > 0 && vb > 0 ? (ab - (a * b) / n) / Math.sqrt(va * vb) : 0;
}

/** The cell shows the picture of an empty slot. */
function pictured(image: ImageData, cell: Cell, scale: number): boolean {
  const seen = new Float64Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    let sum = 0, n = 0;
    for (let y = Math.round(cell.y + (8 + j * 4) * scale); y < Math.round(cell.y + (12 + j * 4) * scale); y++)
      for (let x = Math.round(cell.x + (8 + i * 4) * scale); x < Math.round(cell.x + (12 + i * 4) * scale); x++) {
        const o = (y * image.width + x) * 4;
        sum += 0.114 * image.data[o]! + 0.587 * image.data[o + 1]! + 0.299 * image.data[o + 2]!;
        n++;
      }
    seen[j * SIDE + i] = sum / n;
  }
  const own = pictures.get(cell.slot);
  return (own ? [own] : [...pictures.values()]).some((picture) => match(seen, picture) >= MIN_MATCH);
}

interface Look { white: number; blue: number; picture: number; frame: number }

const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

/** `scale`: window height / 1440. All sizes below are those of a 1440 window. */
function look(image: ImageData, cell: Cell, scale: number): Look {
  const light: number[] = [];
  let white = 0, blue = 0, sum = 0, frame = 0, n = 0;
  for (let y = 2; y < 90; y++) for (let x = 2; x < 90; x++) {
    const px = cell.x + Math.round(x * scale), py = cell.y + Math.round(y * scale);
    if (px >= image.width || py >= image.height) return { white: Infinity, blue: 1, picture: 0, frame: 0 };
    const i = (py * image.width + px) * 4, b = image.data[i]!, g = image.data[i + 1]!, r = image.data[i + 2]!;
    // The frame, without the count's corner.
    if (x < 11 || y < 11 || x >= 81 || y >= 81) {
      if (x >= 64 || y >= 36) { frame += b + g + r; n++; }
      continue;
    }
    // The background, where the picture seldom reaches.
    if (y >= 36 && x >= 12 && x < 80 && y < 80 && (x < 17 || x >= 75 || y >= 75)) { blue += b; sum += b + g + r; }
    if (x < 14 || y < 14 || x >= 78 || y >= 78) continue;
    white = Math.max(white, Math.min(b, g, r));
    light.push(Math.max(b, g, r));
  }
  light.sort((a, b) => a - b);
  const at = (share: number) => light[Math.floor((light.length - 1) * share)]!;
  return { white, blue: sum ? blue / sum : 1, picture: at(0.99) - at(0.1), frame: frame / n };
}

/** The candidates that show every sign of an empty slot. */
export function emptyCells(image: ImageData, cells: Cell[], scale: number): boolean[] {
  const none = cells.map(() => false);
  if (cells.filter((c) => c.counted).length < MIN_READ || !cells.some((c) => c.candidate)) return none;
  const looks = cells.map((c) => look(image, c, scale));
  const white = middle(looks.filter((_, i) => cells[i]!.counted).map((l) => l.white));
  const frame = middle(looks.map((l) => l.frame));
  return looks.map((l, i) => cells[i]!.candidate && l.white <= white * MAX_WHITE && l.blue <= MAX_BLUE && l.picture >= white * MIN_PICTURE &&
    l.frame >= frame * FRAME_RANGE[0] && l.frame <= frame * FRAME_RANGE[1] && pictured(image, cells[i]!, scale));
}
