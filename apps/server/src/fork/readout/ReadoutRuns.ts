/** Fork: the readout hub's view of orchestration, read once per run and written once per readout. */
import { CommandId, ReadoutError, type RunId, type ThreadId } from "@lathe/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as EventSink from "../../orchestration-v2/EventSink.ts";
import * as ThreadManagementService from "../../orchestration-v2/ThreadManagementService.ts";
import { ReadoutRuns } from "./ReadoutHub.ts";

const readoutError = (message: string) => (cause: unknown) => new ReadoutError({ message, cause });

export const layer = Layer.effect(
  ReadoutRuns,
  Effect.gen(function* () {
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const eventSink = yield* EventSink.EventSinkV2;
    const random = yield* SecureRandom.SecureRandom;

    const activeRunRecord = (threadId: ThreadId) =>
      threads
        .getThreadRecords(threadId, ["runs"], {
          runStatuses: ThreadManagementService.ACTIVE_RUN_STATUSES,
        })
        .pipe(
          Effect.map(ThreadManagementService.latestActiveRun),
          Effect.mapError(readoutError("Could not read this thread's run.")),
        );

    const isActive = (threadId: ThreadId, runId: RunId) =>
      activeRunRecord(threadId).pipe(Effect.map((run) => run?.id === runId));

    return ReadoutRuns.of({
      activeRun: Effect.fn("ReadoutRuns.activeRun")(function* (threadId) {
        const run = yield* activeRunRecord(threadId);
        return run === undefined || run.rootNodeId === null
          ? undefined
          : { runId: run.id, nodeId: run.rootNodeId };
      }),
      awaitRunEnd: Effect.fn("ReadoutRuns.awaitRunEnd")(function* (threadId, runId) {
        // Read the sequence before the status, so an end in between is still streamed.
        const afterSequence = yield* eventSink
          .latestSequence({ threadId })
          .pipe(Effect.mapError(readoutError("Could not watch this thread's run.")));
        if (!(yield* isActive(threadId, runId))) return;
        yield* eventSink.stream({ threadId, afterSequence, eventType: "run.updated" }).pipe(
          Stream.filter(
            (stored) =>
              stored.event.type === "run.updated" &&
              stored.event.payload.id === runId &&
              !ThreadManagementService.isActiveRun(stored.event.payload),
          ),
          Stream.take(1),
          Stream.runDrain,
          Effect.mapError(readoutError("Lost this thread's event stream.")),
        );
      }),
      record: Effect.fn("ReadoutRuns.record")(function* (record) {
        const commandId = CommandId.make(`readout:${yield* random.uuidV4()}`);
        yield* threads
          .dispatch({ type: "readout.record", commandId, ...record })
          .pipe(Effect.mapError(readoutError("Could not write the settled readout.")));
      }),
    });
  }),
);
