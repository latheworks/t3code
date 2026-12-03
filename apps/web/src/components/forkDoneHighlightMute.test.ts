import { describe, expect, it } from "vite-plus/test";

import { isCompletionSilencedForNotification } from "./forkDoneHighlightMute";

describe("isCompletionSilencedForNotification", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  const awake = {
    snoozedUntil: null,
    snoozedAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
  };

  it("silences a muted thread's completion and leaves others alone", () => {
    expect(isCompletionSilencedForNotification(awake, now, now)).toBe(false);
    expect(
      isCompletionSilencedForNotification({ ...awake, doneHighlightMuted: true }, now, now),
    ).toBe(true);
    expect(
      isCompletionSilencedForNotification({ ...awake, doneHighlightMuted: false }, now, now),
    ).toBe(false);
  });

  it("still silences a snoozed thread", () => {
    const snoozed = {
      ...awake,
      snoozedAt: "2026-12-03T11:00:00.000Z",
      snoozedUntil: "2026-12-03T13:00:00.000Z",
    };
    expect(isCompletionSilencedForNotification(snoozed, now, now)).toBe(true);
  });
});
