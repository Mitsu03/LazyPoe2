import { expect, it } from "vitest";
import { instantBuyoutFromSearch } from "./listing-sale-type";
import { shownAmount, toListing } from "./trade-listing";

// Patch 1.0.1: old stash notes keep their fractions ("~price 1/3 divine").
it("reads a fractional price, and only rounds what is shown", () => {
  const listing = toListing({ id: "a", listing: { price: { type: "~price", amount: 1 / 3, currency: "divine" }, account: { name: "A#1" } }, item: { note: "~price 1/3 divine" } });
  expect(listing).toMatchObject({ amount: 1 / 3, currency: "divine", note: "~price 1/3 divine" });
  expect([1 / 3, 1.5, 12, 2.3333333, 0.0001].map(shownAmount)).toEqual([0.333, 1.5, 12, 2.33, 0.0001]);
});

// Issue 12: Instant Buyout listings can carry a whisper too; only the search says what they are.
it("marks the listings of an Instant Buyout search, with or without a whisper", () => {
  const answers = [{ whisper: "@Seller Hi" }, {}].map((more, i) => ({ id: String(i), listing: { price: { amount: 1, currency: "divine" }, account: { name: "A#1" }, ...more } }));
  const marks = (option: string) => answers.map((x) => toListing(x, instantBuyoutFromSearch(JSON.stringify({ query: { status: { option } } }))).instant);
  expect(marks("securable")).toEqual([true, true]);
  // A mixed search: the answer says nothing sure, so nothing is claimed.
  expect(marks("available")).toEqual([undefined, undefined]);
});
