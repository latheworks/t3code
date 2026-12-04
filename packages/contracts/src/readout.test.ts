import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { Readout, ReadoutFrame, ReadoutUpdate } from "./readout.ts";

const decodeUpdate = Schema.decodeUnknownSync(ReadoutUpdate);
const decodeReadout = Schema.decodeUnknownSync(Readout);
const decodeFrame = Schema.decodeUnknownSync(ReadoutFrame);

const readout = {
  id: "tests",
  title: "Tests",
  state: "running",
  startedAt: "2026-12-04T12:00:00.000Z",
  updatedAt: "2026-12-04T12:00:01.000Z",
};

describe("ReadoutUpdate", () => {
  it("accepts a slug id with only the fields that changed", () => {
    expect(decodeUpdate({ id: "web-build.1", progress: { value: 42, max: 120 } })).toEqual({
      id: "web-build.1",
      progress: { value: 42, max: 120 },
    });
  });

  it("uses null to clear a part", () => {
    expect(decodeUpdate({ id: "tests", detail: null, bars: null })).toEqual({
      id: "tests",
      detail: null,
      bars: null,
    });
  });

  it("rejects ids that are not slugs", () => {
    expect(() => decodeUpdate({ id: "has space" })).toThrow();
    expect(() => decodeUpdate({ id: "-leading" })).toThrow();
    expect(() => decodeUpdate({ id: "x".repeat(65) })).toThrow();
  });

  it("bounds every series so a frame stays small", () => {
    expect(() =>
      decodeUpdate({ id: "tests", bars: { values: Array.from({ length: 65 }, () => 1) } }),
    ).toThrow();
    expect(() =>
      decodeUpdate({ id: "tests", spark: { values: Array.from({ length: 61 }, () => 1) } }),
    ).toThrow();
    expect(() =>
      decodeUpdate({
        id: "tests",
        stats: Array.from({ length: 9 }, (_, index) => ({ label: `s${index}`, value: index })),
      }),
    ).toThrow();
  });

  it("rejects values that cannot be drawn", () => {
    expect(() => decodeUpdate({ id: "tests", progress: { value: Number.NaN } })).toThrow();
    expect(() => decodeUpdate({ id: "tests", progress: { value: -1 } })).toThrow();
    expect(() => decodeUpdate({ id: "tests", progress: { value: 1, max: 0 } })).toThrow();
    expect(() => decodeUpdate({ id: "tests", bars: { values: [1, -2] } })).toThrow();
  });
});

describe("Readout", () => {
  it("requires a state from the closed set", () => {
    expect(decodeReadout(readout).state).toBe("running");
    expect(() => decodeReadout({ ...readout, state: "paused" })).toThrow();
  });
});

describe("ReadoutFrame", () => {
  it("carries a snapshot or a patch of changed and removed readouts", () => {
    expect(decodeFrame({ kind: "snapshot", readouts: [readout] }).kind).toBe("snapshot");
    expect(decodeFrame({ kind: "patch", upserts: [], removed: ["tests"] })).toEqual({
      kind: "patch",
      upserts: [],
      removed: ["tests"],
    });
  });
});
