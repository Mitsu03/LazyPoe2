import { describe, expect, it } from "vitest";
import { isNewer } from "./upstream-notice";

describe("isNewer", () => {
  it("sees a newer upstream version", () => {
    expect(isNewer("0.3.28", "0.3.27")).toBe(true);
    expect(isNewer("0.4.0", "0.3.28")).toBe(true);
    expect(isNewer("1.0.0", "0.9.9")).toBe(true);
  });
  it("compares numerically, not as text", () => {
    expect(isNewer("0.3.28", "0.3.9")).toBe(true);
    expect(isNewer("0.3.9", "0.3.28")).toBe(false);
  });
  it("is quiet when equal or older", () => {
    expect(isNewer("0.3.28", "0.3.28")).toBe(false);
    expect(isNewer("0.3.27", "0.3.28")).toBe(false);
  });
  it("accepts a v prefix and missing parts", () => {
    expect(isNewer("v0.3.29", "0.3.28")).toBe(true);
    expect(isNewer("0.4", "0.3.28")).toBe(true);
    expect(isNewer("0.3", "0.3.0")).toBe(false);
  });
});
