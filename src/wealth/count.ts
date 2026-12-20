/** A missing or rejected counter is never evidence of an empty slot. */
export type Count = { kind: "exact"; value: number } | { kind: "approximate"; lower: number; upperExclusive: number } | { kind: "unknown" };

/** Parse an already segmented counter, never arbitrary OCR text from an icon. */
export function parseCounter(text: string | null): Count {
  if (text === null) return { kind: "unknown" };
  if (/^[1-9]\d{0,8}$/.test(text)) return { kind: "exact", value: Number(text) };
  const match = /^([1-9]\d{0,3})(?:\.(\d))?K$/.exec(text);
  if (!match) return { kind: "unknown" };
  const lower = Number(match[1]) * 1000 + Number(match[2] ?? 0) * 100;
  return { kind: "approximate", lower, upperExclusive: lower + (match[2] === undefined ? 1000 : 100) };
}
