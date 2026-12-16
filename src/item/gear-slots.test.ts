import { describe, expect, it } from "vitest";
import { gearSlotsFor } from "./gear-slots";

describe("gear slots", () => {
  it("gives weapons two sets, a main hand and an off hand each", () => {
    expect(gearSlotsFor("Daggers")).toEqual(["Weapon 1", "Offhand 1", "Weapon 2", "Offhand 2"]);
    expect(gearSlotsFor("Bows")).toEqual(["Weapon 1", "Weapon 2"]);
    expect(gearSlotsFor("Shields")).toEqual(["Offhand 1", "Offhand 2"]);
    expect(gearSlotsFor("Rings")).toEqual(["Ring 1", "Ring 2", "Ring 3"]);
    expect(gearSlotsFor("Gloves")).toEqual(["Gloves"]);
  });
});
