import { describe, expect, it } from "vitest";
import { mapWithConcurrency, sleep } from "./util.js";

describe("mapWithConcurrency", () => {
  it("caps active work at the requested concurrency and preserves order", async () => {
    let active = 0;
    let peak = 0;
    const delays = [30, 10, 20, 5, 15];
    const results = await mapWithConcurrency([0, 1, 2, 3, 4], 2, async (item) => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(delays[item]);
      active -= 1;
      return item * 2;
    });
    expect(results).toEqual([0, 2, 4, 6, 8]);
    expect(peak).toBe(2);
  });

  it("runs all items when there are fewer items than the limit", async () => {
    const results = await mapWithConcurrency(["a", "b"], 8, async (item, index) => `${index}:${item}`);
    expect(results).toEqual(["0:a", "1:b"]);
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects invalid concurrency %s", async (concurrency) => {
    await expect(mapWithConcurrency([1], concurrency, async (item) => item)).rejects.toThrow(
      "concurrency must be a positive integer",
    );
  });
});
