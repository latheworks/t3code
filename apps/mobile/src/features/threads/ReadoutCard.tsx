import { toServerClock } from "@lathe/client-runtime/clock";
import type {
  EnvironmentId,
  Readout,
  ReadoutBars,
  ReadoutSpark,
  ReadoutStat,
  ReadoutTone,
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
import { useGT, useMessages } from "gt-react-native";
import { memo, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, {
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { withUniwind } from "uniwind";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { useVisibleSecondClock } from "./use-visible-second-clock";

/** Fork: readouts. One frame's ease, so a value glides to the next instead of jumping. */
const READOUT_FRAME_TIMING = { duration: 250, reduceMotion: ReduceMotion.System } as const;
/** Draws in `currentColor`, which `colorClassName` sets from the theme. */
export const ThemedSvg = withUniwind(Svg);
const HEARTBEAT_ENTERING = FadeIn.duration(250).reduceMotion(ReduceMotion.System);
const SPARK_WIDTH = 400;
const SPARK_HEIGHT = 40;

const TONE_TEXT_CLASS: Record<ReadoutTone, string> = {
  success: "text-adaptive-emerald-600-400",
  error: "text-danger-foreground",
  warning: "text-warning-foreground",
  info: "text-adaptive-sky-600-400",
};

/** Pace follows each new readout object; adjusting state in render keeps the compiler on. */
export function useReadoutPace(readout: Readout): ReadoutPace | undefined {
  const [paceState, setPaceState] = useState<{
    readout: Readout;
    pace: ReadoutPace | undefined;
  }>(() => ({ readout, pace: nextReadoutPace(undefined, readout) }));
  if (paceState.readout === readout) return paceState.pace;
  const pace = nextReadoutPace(paceState.pace, readout);
  setPaceState({ readout, pace });
  return pace;
}

/**
 * The ticking tail of a live readout: time left, rate or elapsed. It re-renders once a second on
 * its own, so the card around it renders only when a frame arrives.
 */
export function ReadoutClockText(props: {
  readonly readout: Readout;
  readonly pace: ReadoutPace | undefined;
  readonly environmentId: EnvironmentId;
  readonly className?: string;
}) {
  const resolve = useMessages();
  const nowMs = toServerClock(props.environmentId, useVisibleSecondClock(true));
  const clock = readoutClock(props.readout, props.pace, nowMs, resolve);
  return (
    <Text
      numberOfLines={1}
      className={cn(
        "shrink-0 font-mono text-2xs tabular-nums",
        clock.quiet ? "text-foreground-tertiary" : "text-foreground-muted",
        props.className,
      )}
    >
      {clock.text}
    </Text>
  );
}

/** A dot that fades in once per update, by remounting on it, and holds still in between. */
function Heartbeat(props: { readonly updatedAt: string }) {
  return (
    <Animated.View
      key={props.updatedAt}
      entering={HEARTBEAT_ENTERING}
      className="size-2 shrink-0 rounded-full bg-primary"
    />
  );
}

function ProgressTrack(props: { readonly fraction: number }) {
  const scale = useSharedValue(props.fraction);
  // oxlint-disable-next-line lathe/no-unreasoned-state-sync -- eases the Reanimated fill to each new fraction
  useEffect(() => {
    scale.set(withTiming(props.fraction, READOUT_FRAME_TIMING));
  }, [props.fraction, scale]);
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scale.value }],
    transformOrigin: "left",
  }));
  return (
    <View className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
      <Animated.View className="absolute inset-0 rounded-full bg-primary" style={fillStyle} />
    </View>
  );
}

function Stats(props: { readonly stats: ReadonlyArray<ReadoutStat> }) {
  return (
    <View className="flex-row gap-3.5 overflow-hidden">
      {props.stats.map((stat) => (
        <View key={stat.label} className="min-w-0 shrink">
          <Text
            numberOfLines={1}
            className={cn(
              "font-mono text-sm font-t3-medium tabular-nums text-foreground",
              stat.tone && TONE_TEXT_CLASS[stat.tone],
            )}
          >
            {formatReadoutValue(stat.value)}
          </Text>
          <Text numberOfLines={1} className="text-3xs text-foreground-muted">
            {stat.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A histogram. Bars sit at fixed slots, so a growing series never resizes the ones drawn. */
export function ReadoutBarsChart(props: {
  readonly bars: ReadoutBars;
  readonly compact?: boolean;
}) {
  const compact = props.compact === true;
  const scales = readoutBarScales(props.bars.values, compact ? 12 : 24);
  return (
    <View className={compact ? "w-24" : "min-w-0 flex-1"}>
      <View
        className={cn("flex-row items-end", compact ? "h-5 gap-px" : "h-8 gap-0.5")}
        importantForAccessibility="no-hide-descendants"
      >
        {scales.map((scale, index) => (
          <View
            // oxlint-disable-next-line react/no-array-index-key -- a bar is its bucket position
            key={index}
            className={cn("h-full flex-1 bg-primary/75", compact ? "rounded-xs" : "rounded-t-xs")}
            style={{ transform: [{ scaleY: scale }], transformOrigin: "bottom" }}
          />
        ))}
      </View>
      {!compact && (props.bars.from !== undefined || props.bars.to !== undefined) ? (
        <View className="mt-1 flex-row justify-between">
          <Text className="font-mono text-3xs text-foreground-muted">{props.bars.from}</Text>
          <Text className="font-mono text-3xs text-foreground-muted">{props.bars.to}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function ReadoutSparkLine(props: {
  readonly spark: ReadoutSpark;
  readonly compact?: boolean;
  readonly id: string;
}) {
  const paths = readoutSparkPaths(props.spark.values, SPARK_WIDTH, SPARK_HEIGHT);
  if (paths === null) return null;
  const gradientId = `readout-spark-${props.id.replace(/[^\w-]/g, "_")}`;
  return (
    <View
      className={props.compact === true ? "h-5 w-24" : "h-10 min-w-0 flex-1"}
      importantForAccessibility="no-hide-descendants"
    >
      <ThemedSvg
        width="100%"
        height="100%"
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        preserveAspectRatio="none"
        colorClassName="accent-primary"
      >
        <Defs>
          <LinearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="currentColor" stopOpacity={0.28} />
            <Stop offset="1" stopColor="currentColor" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={paths.area} fill={`url(#${gradientId})`} />
        <Path
          d={paths.line}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </ThemedSvg>
    </View>
  );
}

/** The running instrument in the dock. It eases between frames and its clock ticks on its own. */
export const LiveReadoutCard = memo(function LiveReadoutCard(props: {
  readonly readout: Readout;
  readonly environmentId: EnvironmentId;
}) {
  const { readout } = props;
  const pace = useReadoutPace(readout);
  const { progress, stats, bars, spark } = readout;
  const fraction = readoutProgressFraction(progress);
  const hasStats = stats !== undefined && stats.length > 0;
  const lastSpark = spark?.values.at(-1);
  return (
    <View
      accessibilityLabel={readout.title}
      className="gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-3"
    >
      <View className="min-w-0 flex-row items-center gap-2">
        <Heartbeat updatedAt={readout.updatedAt} />
        <Text numberOfLines={1} className="shrink-0 font-t3-medium text-sm text-foreground">
          {readout.title}
        </Text>
        {readout.detail ? (
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-foreground-muted">
            {readout.detail}
          </Text>
        ) : (
          <View className="flex-1" />
        )}
        {progress === undefined ? null : (
          <Text
            numberOfLines={1}
            className="shrink-0 font-mono text-2xs tabular-nums text-foreground"
          >
            {formatReadoutNumber(progress.value)}
            {progress.max === undefined ? null : (
              <Text className="text-foreground-muted">
                {" / "}
                {formatReadoutNumber(progress.max)}
              </Text>
            )}
            {progress.unit ? <Text className="text-foreground-muted"> {progress.unit}</Text> : null}
          </Text>
        )}
        <ReadoutClockText readout={readout} pace={pace} environmentId={props.environmentId} />
      </View>
      {fraction === null ? null : <ProgressTrack fraction={fraction} />}
      {bars !== undefined || hasStats ? (
        <View className="flex-row items-end gap-4">
          {bars === undefined ? null : <ReadoutBarsChart bars={bars} />}
          {hasStats ? <Stats stats={stats} /> : null}
        </View>
      ) : null}
      {spark === undefined || lastSpark === undefined ? null : (
        <View className="flex-row items-center gap-4">
          <Text
            numberOfLines={1}
            className="shrink-0 font-mono text-xl font-t3-bold tabular-nums text-foreground"
          >
            {formatReadoutNumber(lastSpark)}
            {spark.unit ? (
              <Text className="font-sans text-sm text-foreground-muted"> {spark.unit}</Text>
            ) : null}
          </Text>
          <ReadoutSparkLine spark={spark} id={readout.id} />
        </View>
      )}
    </View>
  );
});

const SETTLED_BADGE: Record<
  Exclude<Readout["state"], "running">,
  { readonly icon: AppSymbolName; readonly tint: string; readonly background: string }
> = {
  done: {
    icon: "checkmark",
    tint: "accent-adaptive-emerald-600-400",
    background: "bg-adaptive-emerald-500-a12-a16",
  },
  failed: { icon: "xmark", tint: "accent-danger-foreground", background: "bg-danger" },
  stopped: { icon: "stop.fill", tint: "accent-icon-muted", background: "bg-grouped-card" },
};

function SettledStateBadge(props: { readonly state: Readout["state"] }) {
  const gt = useGT();
  const state = props.state === "running" ? "stopped" : props.state;
  const label =
    state === "failed"
      ? gt({ context: "readout state" })`Failed`
      : state === "stopped"
        ? gt({ context: "readout state" })`Stopped`
        : gt({ context: "readout state" })`Done`;
  const badge = SETTLED_BADGE[state];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className={cn("size-6 items-center justify-center rounded-full", badge.background)}
    >
      <SymbolView
        name={badge.icon}
        size={state === "stopped" ? 9 : 12}
        tintColorClassName={badge.tint}
        type="monochrome"
      />
    </View>
  );
}

/** The frozen record the feed keeps once a readout ends. */
export const SettledReadoutCard = memo(function SettledReadoutCard(props: {
  readonly readout: Readout;
}) {
  const resolve = useMessages();
  const { readout } = props;
  const { stats, bars, spark } = readout;
  return (
    <View
      accessibilityLabel={readout.title}
      className="mb-3 flex-row items-center gap-3 rounded-2xl border border-border px-3.5 py-3"
    >
      <SettledStateBadge state={readout.state} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text numberOfLines={1} className="font-t3-medium text-sm text-foreground">
          {readout.title}
          {stats?.map((stat, index) => (
            <Text
              key={stat.label}
              className={cn(
                "font-sans",
                stat.tone ? TONE_TEXT_CLASS[stat.tone] : "text-foreground",
              )}
            >
              {index === 0 ? " · " : ", "}
              {formatReadoutValue(stat.value)} {stat.label}
            </Text>
          ))}
        </Text>
        <Text numberOfLines={1} className="font-mono text-2xs tabular-nums text-foreground-muted">
          {settledReadoutSummary(readout, resolve)}
        </Text>
      </View>
      {bars !== undefined && bars.values.length > 0 ? (
        <ReadoutBarsChart bars={bars} compact />
      ) : spark !== undefined ? (
        <ReadoutSparkLine spark={spark} id={readout.id} compact />
      ) : null}
    </View>
  );
});
