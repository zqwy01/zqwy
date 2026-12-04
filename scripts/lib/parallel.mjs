#!/usr/bin/env node
/*
 * Shared helpers for build generators that can use more than one CPU core.
 *
 * The build is a set of small independent jobs: probe audio durations, render
 * covers, minify files. Node itself is single-threaded, so a generator that
 * loops over such jobs uses one core unless it explicitly spreads the work.
 *
 * `resolveJobs()` reads the same BUILD_JOBS variable as build_dist.sh:
 *   0 / empty / unset -> one job per available CPU
 *   N > 0             -> exactly N jobs (BUILD_JOBS=1 keeps the old serial mode)
 */

import os from "node:os";

const MAX_JOBS = 256;

export function availableCpus() {
  // availableParallelism() respects CPU affinity and cgroup limits, which is
  // exactly what we want in Docker. Older Node versions only have cpus().
  const detected = typeof os.availableParallelism === "function"
    ? os.availableParallelism()
    : os.cpus?.().length;
  return Math.max(1, Number(detected) || 1);
}

export function resolveJobs(value = process.env.BUILD_JOBS) {
  const text = value === undefined || value === null || value === "" ? "0" : String(value).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`BUILD_JOBS должно быть целым неотрицательным числом: ${value}`);
  }
  const requested = Number(text);
  if (requested > 0) return Math.min(requested, MAX_JOBS);
  return Math.min(availableCpus(), MAX_JOBS);
}

/**
 * Run `worker(item, index)` for every item with at most `limit` promises in
 * flight. Results keep input order, so generated JSON stays deterministic no
 * matter how many workers are used.
 *
 * @template T, R
 * @param {Iterable<T>} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R> | R} worker
 * @returns {Promise<R[]>}
 */
export async function mapLimit(items, limit, worker) {
  const list = Array.from(items);
  if (!list.length) return [];
  const width = Math.max(1, Math.min(Number(limit) || 1, list.length));
  const results = new Array(list.length);
  let next = 0;

  async function run() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= list.length) return;
      results[index] = await worker(list[index], index);
    }
  }

  await Promise.all(Array.from({ length: width }, run));
  return results;
}
