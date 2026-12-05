import type { SplitLevels } from "./types";

let latest: Record<string, SplitLevels> = {};
let receivedAt = 0;

const STALE_MS = 250;

export function pushLevels(frame: Record<string, SplitLevels>) {
  latest = frame;
  receivedAt = performance.now();
}

export function readLevels(splitId: string, key: string | null): number[] | undefined {
  if (performance.now() - receivedAt > STALE_MS) return undefined;
  const split = latest[splitId];
  if (!split) return undefined;
  return key === null ? split.source : split.outputs[key];
}

export function toMeter(peak: number) {
  if (peak <= 0.001) return 0;
  return Math.max(0, Math.min(1, 1 + (20 * Math.log10(peak)) / 60));
}
