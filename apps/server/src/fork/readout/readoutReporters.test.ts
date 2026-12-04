import { describe, expect, it } from "vite-plus/test";

import { createReadoutReporter } from "./readoutReporters.ts";

const feed = (lines: ReadonlyArray<string>) => {
  const reporter = createReadoutReporter();
  const changed = lines.map((line) => reporter.line(line));
  return { fields: reporter.fields(), changed };
};

describe("createReadoutReporter", () => {
  it("counts vitest files and tests, and bins file times", () => {
    const { fields } = feed([
      " RUN  v5.1.1 /repo/apps/server",
      " ✓ src/a.test.ts (12 tests) 34ms",
      " ✓ |web| src/b.test.ts (3 tests | 1 skipped) 2.5s",
      " ❯ src/c.test.ts (5 tests | 2 failed) 120ms",
      "   × fails on empty input 4ms",
    ]);
    expect(fields.progress).toEqual({ value: 3, unit: "files" });
    expect(fields.stats).toEqual([
      { label: "passed", value: 17, tone: "success" },
      { label: "failed", value: 2, tone: "error" },
      { label: "skipped", value: 1 },
    ]);
    expect(fields.detail).toBe("× fails on empty input");
    expect(fields.bars?.values).toEqual([0, 0, 1, 1, 0, 1, 0, 0]);
  });

  it("follows go test packages, verbose tests, and -json events", () => {
    const plain = feed([
      "ok  \texample.com/a\t0.012s",
      "--- FAIL: TestParse (0.00s)",
      "FAIL\texample.com/b\t1.500s",
      "?   \texample.com/c\t[no test files]",
      "ok  \texample.com/d\t(cached)",
    ]);
    expect(plain.fields.progress).toEqual({ value: 3, unit: "packages" });
    expect(plain.fields.stats).toEqual([
      { label: "passed", value: 2, tone: "success" },
      { label: "failed", value: 1, tone: "error" },
    ]);
    expect(plain.fields.detail).toBe("FAIL example.com/b TestParse");

    const json = feed([
      JSON.stringify({ Action: "run", Package: "example.com/a", Test: "TestA" }),
      JSON.stringify({ Action: "pass", Package: "example.com/a", Test: "TestA", Elapsed: 0 }),
      JSON.stringify({ Action: "pass", Package: "example.com/a", Elapsed: 0.2 }),
      JSON.stringify({ Action: "fail", Package: "example.com/b", Elapsed: 0.4 }),
    ]);
    expect(json.fields.progress).toEqual({ value: 2, unit: "packages" });
    expect(json.fields.stats?.map((stat) => stat.value)).toEqual([1, 1]);
  });

  it("counts cargo tests against each binary's announced total", () => {
    const { fields } = feed([
      "running 3 tests",
      "test parse::empty ... ok",
      "test parse::nested ... FAILED",
      "running 2 tests",
      "test api::get ... ignored",
    ]);
    expect(fields.progress).toEqual({ value: 3, max: 5, unit: "tests" });
    expect(fields.stats).toEqual([
      { label: "passed", value: 1, tone: "success" },
      { label: "failed", value: 1, tone: "error" },
      { label: "ignored", value: 1 },
    ]);
  });

  it("reads pytest's percentage and its closing tally", () => {
    const { fields } = feed([
      "collected 40 items",
      "tests/test_a.py ....F.....                                    [ 25%]",
      "tests/test_b.py ..........                                    [ 50%]",
      "======= 1 failed, 19 passed, 2 skipped in 1.20s =======",
    ]);
    expect(fields.progress).toEqual({ value: 50, max: 100, unit: "%" });
    expect(fields.stats).toEqual([
      { label: "passed", value: 19, tone: "success" },
      { label: "failed", value: 1, tone: "error" },
      { label: "skipped", value: 2 },
    ]);
  });

  it("counts jest suites", () => {
    const { fields } = feed(["PASS src/a.test.js", "FAIL src/b.test.js (1.2 s)"]);
    expect(fields.progress).toEqual({ value: 2, unit: "suites" });
    expect(fields.stats?.map((stat) => stat.value)).toEqual([1, 1]);
  });

  it("shows the latest line of anything it does not recognise, and ignores blank lines", () => {
    const { fields, changed } = feed(["Compiling 12 modules", "   ", "  built in 3.1s  "]);
    expect(fields).toEqual({ detail: "built in 3.1s" });
    expect(changed).toEqual([true, false, true]);
  });

  it("keeps to one runner once it recognises one", () => {
    const { fields } = feed([" ✓ src/a.test.ts (1 test) 3ms", "ok  \texample.com/a\t0.1s"]);
    expect(fields.progress).toEqual({ value: 1, unit: "files" });
  });

  it("keeps details within the readout's limit", () => {
    const { fields } = feed(["x".repeat(500)]);
    expect(fields.detail?.length).toBeLessThanOrEqual(160);
  });
});
