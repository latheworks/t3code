/**
 * Fork: readouts. The process feed's variables, set wherever an agent's processes get
 * LATHE_THREAD_ID. apps/server/src/fork/readout/ReadoutFeed.ts issues the credential.
 */
export const READOUT_FEED_URL_ENV = "LATHE_READOUT_URL";
export const READOUT_FEED_TOKEN_ENV = "LATHE_READOUT_TOKEN";

export interface ReadoutFeedCredential {
  readonly url: string;
  /** Posts readouts to one thread and grants nothing else. */
  readonly token: string;
}

export function readoutFeedEnvironment(
  feed: ReadoutFeedCredential | undefined,
): Readonly<Record<string, string>> {
  return feed === undefined
    ? {}
    : { [READOUT_FEED_URL_ENV]: feed.url, [READOUT_FEED_TOKEN_ENV]: feed.token };
}
