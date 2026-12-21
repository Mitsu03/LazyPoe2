// The order of the currency tables' rows. Display only: the saved readings keep theirs.
import { quantity } from "./history";
import type { Count } from "./count";

export type SortColumn = "name" | "quantity" | "each" | "total";
export interface Sort { by: SortColumn; descending: boolean }
/** A row with its raw numbers; null: unknown, or no price. */
export interface SortableRow { label: string; count: Count; each: number | null; value: number | null }

const COLUMNS: SortColumn[] = ["name", "quantity", "each", "total"];

/** A remembered choice, or undefined (the default order) when it isn't one. */
export function savedSort(saved: unknown): Sort | undefined {
  const s = saved as Partial<Sort> | null | undefined;
  return s && COLUMNS.includes(s.by!) && typeof s.descending === "boolean" ? { by: s.by!, descending: s.descending } : undefined;
}

/** After a click on a header: names from A to Z and numbers from the highest first, then the other way round. */
export const nextSort = (now: Sort | undefined, by: SortColumn): Sort =>
  now?.by === by ? { by, descending: !now.descending } : { by, descending: by !== "name" };

export const ariaSort = (now: Sort | undefined, by: SortColumn) => (now?.by !== by ? "none" : now.descending ? "descending" : "ascending");

/** A sorted copy. What the column has no number for stays at the bottom both ways; ties keep their order. */
export function sortRows<T extends SortableRow>(rows: T[], sort: Sort | undefined, locale = "en"): T[] {
  if (!sort) return rows;
  const way = sort.descending ? -1 : 1;
  if (sort.by === "name") return [...rows].sort((a, b) => way * a.label.localeCompare(b.label, locale));
  const of = (r: T) => (sort.by === "quantity" ? quantity(r.count) : sort.by === "each" ? r.each : r.value);
  return [...rows].sort((a, b) => {
    const x = of(a), y = of(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return way * (x - y);
  });
}
