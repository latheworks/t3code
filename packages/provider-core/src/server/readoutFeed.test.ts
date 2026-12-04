import { describe, expect, it } from "vite-plus/test";

import { readoutFeedEnvironment } from "./readoutFeed.ts";

describe("readoutFeedEnvironment", () => {
  it("names the feed for an agent's processes, and nothing without one", () => {
    expect(
      readoutFeedEnvironment({ url: "http://127.0.0.1:1/api/readouts", token: "abc.def" }),
    ).toEqual({
      LATHE_READOUT_URL: "http://127.0.0.1:1/api/readouts",
      LATHE_READOUT_TOKEN: "abc.def",
    });
    expect(readoutFeedEnvironment(undefined)).toEqual({});
  });
});
