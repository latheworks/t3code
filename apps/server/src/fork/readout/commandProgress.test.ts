import { describe, expect, it } from "vite-plus/test";

import { createCommandProgress } from "./commandProgress.ts";

const read = (chunks: ReadonlyArray<string>) => {
  const progress = createCommandProgress();
  const changed = chunks.map((chunk) => progress.chunk(chunk));
  return { fields: progress.fields(), changed };
};

describe("createCommandProgress", () => {
  it("finds nothing in plain output", () => {
    const { fields, changed } = read(["Compiling 12 modules\n", "done in 3.1s\n"]);
    expect(fields).toBeUndefined();
    expect(changed).toEqual([false, false]);
  });

  it("reads terminal progress escapes, even split across chunks", () => {
    const { fields } = read(["\x1b]9;4;1;3", "7\x07Downloading crates\n"]);
    expect(fields).toEqual({
      progress: { value: 37, max: 100, unit: "%" },
      detail: "Downloading crates",
    });
    expect(read(["\x1b]9;4;3\x1b\\"]).fields).toEqual({});
    expect(read(["\x1b]9;4;2;80\x07"]).fields).toEqual({
      progress: { value: 80, max: 100, unit: "%" },
    });
    expect(read(["\x1b]9;4;1;50\x07", "\x1b]9;4;0;0\x07"]).fields).toBeUndefined();
  });

  it("follows a redrawn percentage once it moves forward", () => {
    const once = read(["Coverage: 85%\n"]);
    expect(once.fields).toBeUndefined();
    const { fields } = read(["Downloading  12%\r", "Downloading  48%\r", "Downloading  48.5%\r"]);
    expect(fields).toEqual({
      progress: { value: 48.5, max: 100, unit: "%" },
      detail: "Downloading 48.5%",
    });
  });

  it("follows a step count once it moves forward against the same total", () => {
    expect(read(["released 12/04\n", "due 13/05\n"]).fields).toBeUndefined();
    const { fields } = read(["[1/40] Building a.o\n", "[2/40] Building b.o\n", "[3/40] Linking\n"]);
    expect(fields).toEqual({ progress: { value: 3, max: 40 }, detail: "[3/40] Linking" });
  });

  it("hands test runner output to the runner reporters", () => {
    const { fields } = read([
      " ✓ src/a.test.ts (4 tests) 12ms\n ❯ src/b.test.ts (2 tests | 1 failed) 40ms\n",
    ]);
    expect(fields).toMatchObject({
      progress: { value: 2, unit: "files" },
      stats: [
        { label: "passed", value: 5 },
        { label: "failed", value: 1, tone: "error" },
      ],
    });
  });

  it("waits for the end of a line, and keeps a runaway line bounded", () => {
    const progress = createCommandProgress();
    expect(progress.chunk("[1/4] a\n[2/4")).toBe(false);
    expect(progress.fields()).toBeUndefined();
    expect(progress.chunk("] b\n")).toBe(true);
    expect(progress.fields()).toMatchObject({ progress: { value: 2, max: 4 } });
    progress.chunk("x".repeat(100_000));
    expect(progress.chunk("\n[3/4] c\n")).toBe(true);
    expect(progress.fields()).toMatchObject({ progress: { value: 3, max: 4 }, detail: "[3/4] c" });
  });
});
