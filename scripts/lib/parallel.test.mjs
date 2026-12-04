import test from "node:test";
import assert from "node:assert/strict";
import { availableCpus, mapLimit, resolveJobs } from "./parallel.mjs";

test("resolveJobs: explicit value wins, zero means all available cores", () => {
  assert.equal(resolveJobs("1"), 1);
  assert.equal(resolveJobs("4"), 4);
  assert.equal(resolveJobs("0"), availableCpus());
  assert.equal(resolveJobs(undefined), availableCpus());
  assert.throws(() => resolveJobs("many"), /BUILD_JOBS/);
  assert.throws(() => resolveJobs("-1"), /BUILD_JOBS/);
});

test("mapLimit keeps input order and never exceeds the worker limit", async () => {
  let active = 0;
  let peak = 0;
  const result = await mapLimit([5, 1, 3, 2, 4], 2, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, value));
    active -= 1;
    return value * 10;
  });

  assert.deepEqual(result, [50, 10, 30, 20, 40]);
  assert.equal(peak, 2);
});

test("mapLimit handles empty input without starting workers", async () => {
  let calls = 0;
  const result = await mapLimit([], 8, async () => { calls += 1; });
  assert.deepEqual(result, []);
  assert.equal(calls, 0);
});
