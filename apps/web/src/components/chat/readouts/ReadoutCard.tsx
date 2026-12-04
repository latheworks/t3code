import { secondTick, toServerClock } from "@lathe/client-runtime/clock";
import type {
  EnvironmentId,
  Readout,
  ReadoutBars,
  ReadoutSpark,
  ReadoutStat,
} from "@lathe/contracts";
import { nextReadoutPace, type ReadoutPace } from "@lathe/shared/readout";
import {
  formatReadoutNumber,
  formatReadoutValue,
  readoutBarScales,
  readoutClock,
  readoutProgressFraction,
  readoutSparkPaths,
  settledReadoutSummary,
} from "@lathe/shared/readoutCopy";
import { useGT, useMessages } from "gt-react";
import { CheckIcon, SquareIcon, XIcon } from "lucide-react";
import { memo, useId, useState } from "react";

import { m } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { tickTextContent } from "~/lib/tickTextContent";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";

import { READOUT_TONE_TEXT_CLASS } from "./ReadoutCard.logic";

const SPARK_WIDTH = 400;
const SPARK_HEIGHT = 44;

function serverNow(environmentId: EnvironmentId | null, clientMs: number): number {
  return environmentId === null ? clientMs : toServerClock(environmentId, clientMs);
}

/**
 * Ref callback that marks the heartbeat quiet once the readout has been silent a while. It
 * rewrites an attribute on the shared second tick, so silence never re-renders the card.
 */
function tickQuiet(isQuiet: (nowMs: number) => boolean) {
  return (node: HTMLElement | null) => {
    if (!node) return;
    const write = () => node.toggleAttribute("data-quiet", isQuiet(Date.now()));
    write();
    return secondTick.subscribe(write);
  };
}

function ProgressTrack({ fraction }: { fraction: number }) {
  return (
    <div className="relative mt-2.5 h-1.5 overflow-hidden rounded-full bg-foreground/8">
      <div
        data-readout-fill=""
        className="absolute inset-0 origin-left rounded-full bg-primary transition-transform duration-250 ease-linear motion-reduce:transition-none"
        style={{ transform: `scaleX(${fraction})` }}
      />
    </div>
  );
}

function Stats({ stats }: { stats: ReadonlyArray<ReadoutStat> }) {
  return (
    <div className="flex gap-3.5 font-mono tabular-nums">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <div
            className={cn(
              "text-sm leading-5 font-semibold text-foreground",
              stat.tone && READOUT_TONE_TEXT_CLASS[stat.tone],
            )}
          >
            {formatReadoutValue(stat.value)}
          </div>
          <div className="font-sans text-2xs leading-4 text-muted-foreground">{stat.label}</div>
        </div>
      ))}
    </div>
  );
}

function Bars({ bars, compact = false }: { bars: ReadoutBars; compact?: boolean }) {
  const scales = readoutBarScales(bars.values, compact ? 12 : 24);
  return (
    <div className={compact ? "w-30" : "min-w-0"}>
      <div aria-hidden className={cn("flex items-end", compact ? "h-5.5 gap-px" : "h-8.5 gap-0.5")}>
        {scales.map((scale, index) => (
          <i
            // oxlint-disable-next-line react/no-array-index-key -- a bar is its bucket position
            key={index}
            className={cn(
              "h-full flex-1 origin-bottom bg-primary/75 transition-transform duration-250 ease-out motion-reduce:transition-none",
              compact ? "rounded-xs" : "rounded-t-xs",
            )}
            style={{ transform: `scaleY(${scale})` }}
          />
        ))}
      </div>
      {!compact && (bars.from !== undefined || bars.to !== undefined) ? (
        <div className="mt-1 flex justify-between font-mono text-3xs leading-3 text-muted-foreground">
          <span>{bars.from}</span>
          <span>{bars.to}</span>
        </div>
      ) : null}
    </div>
  );
}

function SparkLine({ spark, compact = false }: { spark: ReadoutSpark; compact?: boolean }) {
  const gradientId = useId();
  const paths = readoutSparkPaths(spark.values, SPARK_WIDTH, SPARK_HEIGHT);
  if (paths === null) return null;
  return (
    <svg
      aria-hidden
      className={cn("block", compact ? "h-5.5 w-30" : "h-11 min-w-0 flex-1")}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.28" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={paths.area} fill={`url(#${gradientId})`} />
      <path
        d={paths.line}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="1.75"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function LiveReadoutCard({
  readout,
  environmentId,
}: {
  readout: Readout;
  environmentId: EnvironmentId | null;
}) {
  // Pace follows each new readout object; adjusting state in render keeps the compiler on.
  const [paceState, setPaceState] = useState<{
    readout: Readout;
    pace: ReadoutPace | undefined;
  }>(() => ({ readout, pace: nextReadoutPace(undefined, readout) }));
  let pace = paceState.pace;
  if (paceState.readout !== readout) {
    pace = nextReadoutPace(paceState.pace, readout);
    setPaceState({ readout, pace });
  }

  const { progress, stats, bars, spark } = readout;
  const fraction = readoutProgressFraction(progress);
  const hasStats = stats !== undefined && stats.length > 0;
  const lastSpark = spark?.values.at(-1);
  const clockPrefix = progress === undefined ? "" : "· ";

  return (
    <section
      ref={observeVisibleAnimation}
      aria-label={readout.title}
      data-readout-card="live"
      className="rounded-lg border border-border/70 bg-card px-3.5 py-3"
    >
      <div className="flex min-w-0 items-center gap-2.5 leading-5">
        <span
          ref={tickQuiet(
            (nowMs) => readoutClock(readout, pace, serverNow(environmentId, nowMs), m).quiet,
          )}
          className="relative size-2 flex-none rounded-full bg-primary data-quiet:bg-muted-foreground data-quiet:opacity-50"
        >
          <span
            key={readout.updatedAt}
            aria-hidden
            className="readout-ping absolute inset-0 rounded-full border border-primary"
          />
        </span>
        <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-foreground">
          {readout.title}
        </span>
        {readout.detail ? (
          <span className="min-w-0 truncate text-xs text-muted-foreground">{readout.detail}</span>
        ) : null}
        <span className="ml-auto shrink-0 font-mono text-xs whitespace-nowrap text-foreground tabular-nums">
          {progress === undefined ? null : (
            <>
              <span data-readout-value="">{formatReadoutNumber(progress.value)}</span>
              {progress.max === undefined ? null : (
                <span className="text-muted-foreground">
                  {" / "}
                  {formatReadoutNumber(progress.max)}
                </span>
              )}
              {progress.unit ? (
                <span className="text-muted-foreground"> {progress.unit}</span>
              ) : null}{" "}
            </>
          )}
          <span
            data-readout-clock=""
            className="text-muted-foreground"
            ref={tickTextContent(
              (nowMs) =>
                clockPrefix + readoutClock(readout, pace, serverNow(environmentId, nowMs), m).text,
              true,
            )}
          />
        </span>
      </div>
      {fraction === null ? null : <ProgressTrack fraction={fraction} />}
      {bars !== undefined || hasStats ? (
        <div
          className={cn(
            "mt-3 grid items-end gap-4",
            bars !== undefined && hasStats && "grid-cols-[minmax(0,1fr)_auto]",
          )}
        >
          {bars === undefined ? null : <Bars bars={bars} />}
          {hasStats ? <Stats stats={stats} /> : null}
        </div>
      ) : null}
      {spark === undefined || lastSpark === undefined ? null : (
        <div className="mt-2 flex items-center gap-4">
          <div className="shrink-0 font-mono text-xl leading-7 font-semibold tracking-tight text-foreground tabular-nums">
            {formatReadoutNumber(lastSpark)}
            {spark.unit ? (
              <span className="text-sm font-normal text-muted-foreground"> {spark.unit}</span>
            ) : null}
          </div>
          <SparkLine spark={spark} />
        </div>
      )}
    </section>
  );
}

function SettledStateBadge({ state }: { state: Readout["state"] }) {
  const gt = useGT();
  const label =
    state === "failed"
      ? gt({ context: "readout state" })`Failed`
      : state === "stopped"
        ? gt({ context: "readout state" })`Stopped`
        : gt({ context: "readout state" })`Done`;
  const Icon = state === "failed" ? XIcon : state === "stopped" ? SquareIcon : CheckIcon;
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "grid size-5.5 place-items-center rounded-full",
        state === "failed"
          ? "bg-destructive/15 text-destructive-foreground"
          : state === "stopped"
            ? "bg-muted text-muted-foreground"
            : "bg-success/15 text-success-foreground",
      )}
    >
      <Icon className={state === "stopped" ? "size-2.5" : "size-3.5"} strokeWidth={2.5} />
    </span>
  );
}

function SettledReadoutCard({ readout }: { readout: Readout }) {
  const messages = useMessages();
  const { stats, bars, spark } = readout;
  return (
    <section
      aria-label={readout.title}
      data-readout-card="settled"
      data-readout-state={readout.state}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border px-3.5 py-3"
    >
      <SettledStateBadge state={readout.state} />
      <div className="min-w-0">
        <div className="truncate text-sm leading-5 font-semibold text-foreground">
          {readout.title}
          {stats?.map((stat, index) => (
            <span
              key={stat.label}
              className={cn("font-normal", stat.tone && READOUT_TONE_TEXT_CLASS[stat.tone])}
            >
              {index === 0 ? " · " : ", "}
              <span className="tabular-nums">{formatReadoutValue(stat.value)}</span> {stat.label}
            </span>
          ))}
        </div>
        <div className="truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums">
          {settledReadoutSummary(readout, messages)}
        </div>
      </div>
      {bars !== undefined && bars.values.length > 0 ? (
        <Bars bars={bars} compact />
      ) : spark !== undefined ? (
        <SparkLine spark={spark} compact />
      ) : null}
    </section>
  );
}

/**
 * One readout. `live` is the running instrument in the dock: it eases between frames and ticks
 * its clock through the DOM. `settled` is the frozen record the timeline keeps once it ends.
 */
export const ReadoutCard = memo(function ReadoutCard(
  props:
    | { readout: Readout; variant: "live"; environmentId: EnvironmentId | null }
    | { readout: Readout; variant: "settled" },
) {
  return props.variant === "live" ? (
    <LiveReadoutCard readout={props.readout} environmentId={props.environmentId} />
  ) : (
    <SettledReadoutCard readout={props.readout} />
  );
});
