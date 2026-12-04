import type { ReadoutTone } from "@lathe/contracts";

export const READOUT_TONE_TEXT_CLASS: Record<ReadoutTone, string> = {
  success: "text-success-foreground",
  error: "text-destructive-foreground",
  warning: "text-warning-foreground",
  info: "text-info-foreground",
};
