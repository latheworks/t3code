import type { Readout } from "@lathe/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { nextReadoutPace } from "./readout.ts";
import {
  formatReadoutNumber,
  readoutBarScales,
  readoutClock,
  readoutPillNumbers,
  readoutSparkPaths,
  settledReadoutSummary,
} from "./readoutCopy.ts";

const atMs = (seconds: number) => Date.UTC(2026, 11, 4, 12, 0, 0) + seconds * 1000;
const iso = (seconds: number) => DateTime.formatIso(DateTime.makeUnsafe(atMs(seconds)));

const readout = (overrides: Partial<Readout> = {}): Readout => ({
  id: "tests",
  title: "Tests",
  state: "running",
  startedAt: iso(0),
  updatedAt: iso(0),
  ...overrides,
});

describe("formatReadoutNumber", () => {
  it.each([
    [4.2134, "4.21"],
    [17.94, "17.9"],
    [2010, "2,010"],
    [0, "0"],
  ])("formats %d as %s", (value, expected) => {
    expect(formatReadoutNumber(value, "en-US")).toBe(expected);
  });
});

describe("readoutClock", () => {
  it("counts down the time left from the pace of progress", () => {
    const first = readout({ progress: { value: 0, max: 100 }, updatedAt: iso(0) });
    const second = readout({ progress: { value: 20, max: 100 }, updatedAt: iso(10) });
    const pace = nextReadoutPace(nextReadoutPace(undefined, first), second);
    // 2 units/s with 80 left is 40s at the update, 37s three seconds later.
    expect(readoutClock(second, pace, atMs(10))).toEqual({
      text: "40s left",
      quiet: false,
    });
    expect(readoutClock(second, pace, atMs(13)).text).toBe("37s left");
  });

  it("shows the rate for a count with no end, and elapsed time before any pace", () => {
    const first = readout({ progress: { value: 0, unit: "files" }, updatedAt: iso(0) });
    const second = readout({ progress: { value: 50, unit: "files" }, updatedAt: iso(5) });
    const pace = nextReadoutPace(nextReadoutPace(undefined, first), second);
    expect(readoutClock(second, pace, atMs(5)).text).toBe("10 files/s");
    expect(readoutClock(readout({ updatedAt: iso(72) }), undefined, atMs(75)).text).toBe("1m 15s");
  });

  it("goes quiet after ten silent seconds", () => {
    const quiet = readoutClock(readout({ updatedAt: iso(0) }), undefined, atMs(12));
    expect(quiet).toEqual({ text: "updated 12s ago", quiet: true });
    expect(readoutClock(readout(), undefined, atMs(9)).quiet).toBe(false);
  });
});

describe("settledReadoutSummary", () => {
  it("leads with the last trend value when there is no count", () => {
    const settled = readout({
      state: "done",
      spark: { values: [4.8, 4.2, 4.04], unit: "ms" },
      updatedAt: iso(84),
    });
    expect(settledReadoutSummary(settled, undefined, "en-US")).toBe("4.04 ms · 1m 24s");
  });

  it("joins the count, duration, average rate and detail", () => {
    const settled = readout({
      state: "done",
      progress: { value: 2010, max: 2010, unit: "tests" },
      detail: "vp test run",
      updatedAt: iso(112),
    });
    expect(settledReadoutSummary(settled, undefined, "en-US")).toBe(
      "2,010 tests · 1m 52s · 17.9 tests/s · vp test run",
    );
    expect(
      settledReadoutSummary(
        readout({ state: "failed", progress: { value: 3, max: 10 }, updatedAt: iso(0.5) }),
        undefined,
        "en-US",
      ),
    ).toBe("3 / 10 · 1s");
  });
});

describe("readoutPillNumbers", () => {
  it("shows the count against its end, an open count with its unit, or the last trend value", () => {
    expect(
      readoutPillNumbers(readout({ progress: { value: 3, max: 10, unit: "tests" } }), "en-US"),
    ).toBe("3 / 10");
    expect(readoutPillNumbers(readout({ progress: { value: 2010, unit: "files" } }), "en-US")).toBe(
      "2,010 files",
    );
    expect(
      readoutPillNumbers(readout({ spark: { values: [4.8, 4.21], unit: "ms" } }), "en-US"),
    ).toBe("4.21 ms");
    expect(readoutPillNumbers(readout())).toBeNull();
  });
});

describe("readout charts", () => {
  it("draws a flat spark through the middle and scales bars to the tallest", () => {
    expect(readoutSparkPaths([1], 10, 10)).toBeNull();
    expect(readoutSparkPaths([2, 2], 10, 10)?.line).toBe("M0.0 5.0 L10.0 5.0");
    expect(readoutBarScales([0, 5, 10])).toEqual([0.02, 0.5, 1]);
  });

  it("pads a short series with empty slots so early bars keep their width", () => {
    expect(readoutBarScales([5, 10], 4)).toEqual([0.5, 1, 0, 0]);
    expect(readoutBarScales([1, 2, 3], 2)).toHaveLength(3);
  });
});
