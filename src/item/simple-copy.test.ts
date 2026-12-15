import { describe, expect, it } from "vitest";
import crossbow from "./fixtures/rare-crossbow.txt?raw";
import flask from "./fixtures/normal-flask.txt?raw";
import { isSimpleCopy, parseItem } from "./parser";


describe("simple copy warning", () => {
  it("is not shown for a Normal item, which has no modifier headers to find", () => {
    expect(isSimpleCopy(parseItem(flask)!)).toBe(false);
  });

  it("is shown for a rare item copied with Ctrl+C", () => {
    const simple = crossbow.replace(/\r/g, "").split("\n").filter((l) => !l.startsWith("{")).join("\n");
    expect(isSimpleCopy(parseItem(simple)!)).toBe(true);
    expect(isSimpleCopy(parseItem(crossbow)!)).toBe(false);
  });
});
