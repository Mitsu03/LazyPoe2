import { expect, it } from "vitest";
import { isNewSize, savedSize } from "./new-size";

it("marks every height as being tested, except 1080 and 1440", () => {
  expect([[1920, 1080], [2560, 1440], [3440, 1440]].some(([width, height]) => isNewSize({ width: width!, height: height! }))).toBe(false);
  expect([[3840, 2160], [5120, 2160], [2560, 1439], [1920, 1200]].every(([width, height]) => isNewSize({ width: width!, height: height! }))).toBe(true);
});
it("keeps only a real size of the last reading", () => {
  expect(savedSize({ width: 3840, height: 2160, more: 1 })).toEqual({ width: 3840, height: 2160 });
  for (const wrong of [undefined, null, "2160", { width: 3840 }, { width: "3840", height: 2160 }, { width: 0, height: 0 }]) expect(savedSize(wrong)).toBeUndefined();
});
