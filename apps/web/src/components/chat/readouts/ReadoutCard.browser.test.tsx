import type { Readout } from "@lathe/contracts";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";
import { render } from "../../../../test/render";
import { ReadoutCard } from "./ReadoutCard";

const tests: Readout = {
  id: "tests",
  title: "Tests",
  state: "running",
  detail: "vp test run apps/web",
  progress: { value: 1005, max: 2010, unit: "tests" },
  stats: [
    { label: "passed", value: 1270, tone: "success" },
    { label: "failed", value: 14, tone: "error" },
  ],
  bars: { values: [1, 4, 9, 3], from: "0 ms", to: "2 s" },
  startedAt: "2026-12-04T12:00:00.000Z",
  updatedAt: "2026-12-04T12:01:12.000Z",
};

describe("ReadoutCard", () => {
  it("renders a live readout's numbers, bar and toned stats", async () => {
    await using screen = await render(
      <ReadoutCard variant="live" readout={tests} environmentId={null} />,
    );
    const card = screen.getByRole("region", { name: "Tests" });
    await expect.element(card).toMatchTextContent("1,005 / 2,010 tests");
    await expect.element(card).toMatchTextContent("vp test run apps/web");
    const fill = screen.container.querySelector<HTMLElement>("[data-readout-fill]");
    expect(fill?.style.transform).toBe("scaleX(0.5)");
    await expect
      .element(screen.getByText("14", { exact: true }))
      .toHaveClass("text-destructive-foreground");
    await expect
      .element(screen.getByText("1,270", { exact: true }))
      .toHaveClass("text-success-foreground");
    await expect.element(screen.getByText("2 s")).toBeVisible();
  });

  it("freezes a failed readout with its badge and summary", async () => {
    await using screen = await render(
      <ReadoutCard
        variant="settled"
        readout={{ ...tests, state: "failed", updatedAt: "2026-12-04T12:01:52.000Z" }}
      />,
    );
    await expect.element(screen.getByRole("img", { name: "Failed" })).toBeVisible();
    await expect
      .element(screen.getByRole("region", { name: "Tests" }))
      .toMatchTextContent("1,005 / 2,010 tests · 1m 52s · 8.97 tests/s · vp test run apps/web");
    expect(screen.container.querySelector("[data-readout-fill]")).toBeNull();
  });
});
