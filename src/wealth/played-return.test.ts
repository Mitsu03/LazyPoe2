import { describe, expect, it, vi } from "vitest";
import { createPlayedReturn } from "./played-return";

describe("manual /played return route", () => {
  it("returns once when the command settles, without resending", async () => {
    const restore = vi.fn(async () => {});
    const pending = vi.fn();
    const route = createPlayedReturn(pending, restore);
    route.begin();
    expect(pending).toHaveBeenLastCalledWith(true);
    await route.finish();
    await route.finish();
    expect(restore).toHaveBeenCalledOnce();
    expect(pending).toHaveBeenLastCalledWith(false);
  });
  it("never returns after cancellation, even with a late completion", async () => {
    const restore = vi.fn(async () => {});
    const route = createPlayedReturn(vi.fn(), restore);
    route.begin();
    route.cancel();
    await route.finish();
    expect(restore).not.toHaveBeenCalled();
  });
  it("consumes the route even if restoration fails; a new click can return", async () => {
    const restore = vi.fn().mockRejectedValueOnce(new Error("closed")).mockResolvedValue(undefined);
    const pending = vi.fn();
    const route = createPlayedReturn(pending, restore);
    route.begin();
    await route.finish();
    await route.finish();
    expect(restore).toHaveBeenCalledOnce();
    expect(pending).toHaveBeenLastCalledWith(false);
    route.begin();
    await route.finish();
    expect(restore).toHaveBeenCalledTimes(2);
  });
  it("does not let an old restoration clear a newer request", async () => {
    let resolve!: () => void;
    const pending = vi.fn();
    const route = createPlayedReturn(pending, () => new Promise<void>(r => { resolve = r; }));
    route.begin();
    const old = route.finish();
    route.cancel();
    route.begin();
    resolve();
    await old;
    expect(pending).toHaveBeenLastCalledWith(true);
  });
});
