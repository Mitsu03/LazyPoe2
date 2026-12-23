import { describe, expect, it } from "vitest";
import { ariaSort, nextSort, savedSort, sortRows, type Sort, type SortableRow } from "./sort";

const row = (label: string, n: number | null, each: number | null): SortableRow => ({
  label, each,
  count: n === null ? { kind: "unknown" } : { kind: "exact", value: n },
  value: n === null || each === null ? null : n * each,
});
const rows = [row("Regal", 5, 0.001), row("Vaal", null, 2), row("Chaos", 40, 0.0014), row("Alchemy", 5, null), row("Divine", 5, 300), row("Exalted", 0, 1)];
const order = (by: Sort["by"], descending: boolean, list = rows) => sortRows(list, { by, descending }).map((r) => r.label);

describe("sorting the currency table", () => {
  it("keeps the order until a header is clicked, and never changes the rows given", () => {
    const before = JSON.stringify(rows);
    expect(sortRows(rows, undefined)).toEqual(rows);
    order("total", true);
    expect(JSON.stringify(rows)).toBe(before);
  });
  it("starts with the highest number or with A, and a second click reverses", () => {
    expect(nextSort(undefined, "name")).toEqual({ by: "name", descending: false });
    for (const by of ["quantity", "each", "total"] as const) {
      const first = nextSort({ by: "name", descending: true }, by);
      expect(first).toEqual({ by, descending: true });
      expect(nextSort(first, by)).toEqual({ by, descending: false });
      expect(nextSort(nextSort(first, by), by)).toEqual(first);
    }
  });
  it("sorts names both ways", () => {
    expect(order("name", false)).toEqual(["Alchemy", "Chaos", "Divine", "Exalted", "Regal", "Vaal"]);
    expect(order("name", true)).toEqual(["Vaal", "Regal", "Exalted", "Divine", "Chaos", "Alchemy"]);
  });
  it("keeps unknown and unpriced rows at the bottom both ways, ties in their order", () => {
    expect(order("quantity", true)).toEqual(["Chaos", "Regal", "Alchemy", "Divine", "Exalted", "Vaal"]);
    expect(order("quantity", false)).toEqual(["Exalted", "Regal", "Alchemy", "Divine", "Chaos", "Vaal"]);
    expect(order("total", true)).toEqual(["Divine", "Chaos", "Regal", "Exalted", "Vaal", "Alchemy"]);
    expect(order("total", false)).toEqual(["Exalted", "Regal", "Chaos", "Divine", "Vaal", "Alchemy"]);
  });
  it("compares the raw numbers: 0.001 and 0.0014 are written the same", () => {
    expect(order("each", true)).toEqual(["Divine", "Vaal", "Exalted", "Chaos", "Regal", "Alchemy"]);
    expect(order("each", false)).toEqual(["Regal", "Chaos", "Exalted", "Vaal", "Divine", "Alchemy"]);
  });
  it("counts an abbreviated counter for its lower bound", () => {
    const list: SortableRow[] = [row("A", 21_700, 1), { ...row("B", 1, 1), count: { kind: "approximate", lower: 21_600, upperExclusive: 21_700 } }];
    expect(order("quantity", false, list)).toEqual(["B", "A"]);
  });
  it("remembers only a valid choice, and says it to screen readers", () => {
    const sort: Sort = { by: "each", descending: false };
    expect(savedSort(JSON.parse(JSON.stringify(sort)))).toEqual(sort);
    for (const bad of [undefined, null, "each", { by: "other", descending: true }, { by: "each" }]) expect(savedSort(bad)).toBeUndefined();
    expect([ariaSort(sort, "each"), ariaSort({ ...sort, descending: true }, "each"), ariaSort(sort, "name"), ariaSort(undefined, "name")]).toEqual(["ascending", "descending", "none", "none"]);
  });
});
