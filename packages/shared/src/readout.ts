import { READOUT_MAX_SPARK, type Readout, type ReadoutUpdate } from "@lathe/contracts";

type ClearableKey = "detail" | "progress" | "stats" | "bars" | "spark";
const CLEARABLE_KEYS: ReadonlyArray<ClearableKey> = [
  "detail",
  "progress",
  "stats",
  "bars",
  "spark",
];

/** Merges an update into a readout: absent fields are kept, null clears, spark points append. */
export function applyReadoutUpdate(
  previous: Readout | undefined,
  update: ReadoutUpdate,
  now: string,
): Readout {
  const next: { -readonly [K in keyof Readout]: Readout[K] } = {
    id: update.id,
    title: update.title ?? previous?.title ?? update.id,
    state: update.state ?? previous?.state ?? "running",
    startedAt: previous?.startedAt ?? now,
    updatedAt: now,
  };
  for (const key of CLEARABLE_KEYS) {
    const value = key in update ? update[key] : previous?.[key];
    if (value !== undefined && value !== null) Object.assign(next, { [key]: value });
  }
  if (update.sparkPush !== undefined && update.sparkPush.length > 0) {
    const values = [...(next.spark?.values ?? []), ...update.sparkPush].slice(-READOUT_MAX_SPARK);
    next.spark = { ...next.spark, values };
  }
  return next;
}

export interface ReadoutPace {
  readonly value: number;
  readonly atMs: number;
  /** Progress units per millisecond, smoothed; undefined until two updates moved forward. */
  readonly rate: number | undefined;
}

const PACE_SMOOTHING = 0.3;

/** Rate of progress by server time, so network jitter does not move the estimate. */
export function nextReadoutPace(
  previous: ReadoutPace | undefined,
  readout: Readout,
): ReadoutPace | undefined {
  const value = readout.progress?.value;
  if (value === undefined) return undefined;
  const atMs = Date.parse(readout.updatedAt);
  if (previous === undefined || value < previous.value) return { value, atMs, rate: undefined };
  const elapsed = atMs - previous.atMs;
  if (elapsed <= 0 || value === previous.value) return previous;
  const instant = (value - previous.value) / elapsed;
  const rate =
    previous.rate === undefined
      ? instant
      : previous.rate * (1 - PACE_SMOOTHING) + instant * PACE_SMOOTHING;
  return { value, atMs, rate };
}

/** Milliseconds left at the current pace, when the readout has a known end. */
export function readoutEta(pace: ReadoutPace | undefined, readout: Readout): number | undefined {
  const max = readout.progress?.max;
  if (pace?.rate === undefined || pace.rate <= 0 || max === undefined) return undefined;
  return Math.max(0, (max - pace.value) / pace.rate);
}

/** One line for agents reading thread history and for compact rows. */
export function readoutSummary(readout: Readout): string {
  const progress = readout.progress;
  const parts = [
    progress === undefined
      ? undefined
      : [
          progress.max === undefined ? `${progress.value}` : `${progress.value}/${progress.max}`,
          progress.unit,
        ]
          .filter(Boolean)
          .join(" "),
    readout.stats?.map((stat) => `${stat.label} ${stat.value}`).join(", "),
    readout.detail,
  ].filter((part): part is string => part !== undefined && part.length > 0);
  const head = `${readout.title} (${readout.state})`;
  return parts.length === 0 ? head : `${head}: ${parts.join("; ")}`;
}
