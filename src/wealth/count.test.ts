import { describe, expect, it } from "vitest";
import { parseCounter } from "./count";

describe("segmented Currency counters", () => {
  it("keeps missing, masked, ambiguous and zero-looking counters unknown", () => {
    for (const text of [null, "", "0", "O", "1O3", " 103", "103 art", "1.23K", "01", "-1", "1,000"]) {
      expect(parseCounter(text)).toEqual({ kind: "unknown" });
    }
  });
  it("accepts whole quantities without completing missing digits", () => {
    expect(parseCounter("204")).toEqual({ kind: "exact", value: 204 });
  });
  it("retains the precision of abbreviated counters", () => {
    expect(parseCounter("21.6K")).toEqual({ kind: "approximate", lower: 21600, upperExclusive: 21700 });
    expect(parseCounter("2K")).toEqual({ kind: "approximate", lower: 2000, upperExclusive: 3000 });
  });
});
