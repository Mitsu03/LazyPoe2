import { describe, it, expect } from "vitest";
// @ts-expect-error Node-only fixture harness
import { readFileSync } from "node:fs";
import { readCurrency } from "./reader";

declare const process: { env: Record<string, string | undefined> };

describe("Currency image reader", () => {
  it("rejects unknown dimensions and an obscured layout", () => {
    expect(() => readCurrency({ width: 866, height: 1014, data: new Uint8Array() })).toThrow(/dimensions/);
    expect(() => readCurrency({ width: 1920, height: 1080, data: new Uint8Array(1920*1080*4) })).toThrow(/layout/);
  });
  it.skipIf(!process.env.WEALTH_FIXTURES)("measures public reference images without interpreting rejected counters as zero", () => {
    expect(() => readCurrency({ width:1920, height:1080, data:new Uint8Array(readFileSync(`${process.env.WEALTH_FIXTURES}/wealth-non-currency.bgra`)) })).toThrow(/layout/);
    for (const [name, width, height] of [["currency",1920,1080],["currency_art_near_count",2560,1440],["currency_art_under_count",2560,1440],["1080_currency_text_large",1920,1080],["1080_currency_text_verylarge",1920,1080],["1440_currency_text_large",2560,1440],["1440_currency_text_verylarge",2560,1440]] as const) {
      const prefix = `${process.env.WEALTH_FIXTURES}/wealth-${name}`;
      const expected = JSON.parse(readFileSync(`${prefix}-expected.json`, "utf8")).slots as Record<string, number>;
      const result = readCurrency({ width, height, data: new Uint8Array(readFileSync(`${prefix}.bgra`)) });
      let errors = 0, accepted = 0;
      for (const slot of result) if (slot.count.kind === "exact") {
        accepted++;
        if (slot.count.value !== expected[slot.slot]) errors++;
      }
      console.info({ name, accepted, rejected: result.length-accepted, errors });
      expect(errors).toBe(0);
      expect(result.filter(s => s.count.kind === "exact" && s.count.value === 0).length).toBeGreaterThan(0);
      expect(accepted).toBeGreaterThan(8);
      if (name === "currency") {
        const masked = new Uint8Array(readFileSync(`${prefix}.bgra`));
        // Public fixture only: hide the first counter while leaving other slots readable.
        for (let y=150; y<178; y++) for (let x=35; x<95; x++) {
          const offset=(y*width+x)*4;
          masked[offset]=0; masked[offset+1]=0; masked[offset+2]=0;
        }
        const obscured = readCurrency({ width, height, data: masked });
        expect(obscured.find(s => s.slot === "0,0")!.count.kind).toBe("unknown");
      }
    }
  });
});
