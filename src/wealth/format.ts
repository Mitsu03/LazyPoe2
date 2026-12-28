// How Wealth writes numbers and times: never more than two decimals.
import { language, short, type Language } from "../i18n";

const two = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function num(n: number): string {
  if (n > 0 && n < 0.005) return "<0.01";
  return two.format(Math.abs(n) < 0.005 ? 0 : n);
}
export const signed = (n: number) => (n >= 0.005 ? `+${num(n)}` : num(n));

/** "1 h 02 min", "12 min", "45 s". */
export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} ${short("s")}`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} ${short("min")}` : `${Math.floor(minutes / 60)} ${short("h")} ${String(minutes % 60).padStart(2, "0")} ${short("min")}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Korean and Chinese write the month as a number, and the year first (see day). */
const NUMBERED: Partial<Record<Language, [year: string, month: string, day: string]>> = { ko: ["년 ", "월 ", "일"], "zh-Hant": ["年", "月", "日"] };
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  ru: ["янв.", "февр.", "мар.", "апр.", "мая", "июн.", "июл.", "авг.", "сент.", "окт.", "нояб.", "дек."],
} as const;
/** "20 Dec 17:25" (with the year when it isn't this one). */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at);
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : String(d.getFullYear());
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`, numbered = NUMBERED[language.value];
  if (numbered) return `${year && year + numbered[0]}${d.getMonth() + 1}${numbered[1]}${d.getDate()}${numbered[2]} ${time}`;
  return `${d.getDate()} ${MONTHS[language.value as keyof typeof MONTHS][d.getMonth()]}${year && ` ${year}`} ${time}`;
}

export interface Label { x: number; text: string; anchor: "start" | "middle" | "end" }
/** The dates written under the curve: as many points' as fit, the first and last ones first. */
export function dateLabels(points: { x: number; at: number }[], left: number, right: number): Label[] {
  const first = points[0], last = points[points.length - 1];
  if (!first || !last) return [];
  const char = 6.2, gap = 12;
  const placed: { from: number; to: number; label: Label }[] = [];
  const place = (p: { x: number; at: number }) => {
    const text = when(p.at, last.at), width = [...text].reduce((sum, c) => sum + (c >= "\u3000" ? 2 : 1) * char, 0);
    const anchor = p.x - width / 2 < left ? "start" : p.x + width / 2 > right ? "end" : "middle";
    const from = anchor === "start" ? p.x : anchor === "end" ? p.x - width : p.x - width / 2;
    if (placed.some((o) => from < o.to + gap && from + width + gap > o.from)) return;
    placed.push({ from, to: from + width, label: { x: p.x, text, anchor } });
  };
  place(last);
  place(first);
  points.slice(1, -1).forEach(place);
  return placed.sort((a, b) => a.from - b.from).map((p) => p.label);
}
