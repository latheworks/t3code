import { assert, describe, it } from "@effect/vitest";
import {
  NodeId,
  READOUT_MAX_RUNNING_PER_THREAD,
  type ReadoutFrame,
  RunId,
  ThreadId,
} from "@lathe/contracts";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ReadoutHub from "./ReadoutHub.ts";

const THREAD = ThreadId.make("thread-readouts");
const OTHER_THREAD = ThreadId.make("thread-other");
const RUN = RunId.make("run-1");
const NODE = NodeId.make("node-1");

interface FakeRuns {
  readonly recorded: Ref.Ref<ReadonlyArray<ReadoutHub.ReadoutRecord>>;
  readonly runEnded: Deferred.Deferred<void>;
  readonly active: Ref.Ref<boolean>;
}

class Fake extends Context.Service<Fake, FakeRuns>()("lathe/fork/readout/ReadoutHub.test/Fake") {}

const layerFake = Layer.effect(
  Fake,
  Effect.gen(function* () {
    return Fake.of({
      recorded: yield* Ref.make<ReadonlyArray<ReadoutHub.ReadoutRecord>>([]),
      runEnded: yield* Deferred.make<void>(),
      active: yield* Ref.make(true),
    });
  }),
);

const layerRuns = Layer.effect(
  ReadoutHub.ReadoutRuns,
  Effect.gen(function* () {
    const fake = yield* Fake;
    return ReadoutHub.ReadoutRuns.of({
      activeRun: () =>
        Ref.get(fake.active).pipe(
          Effect.map((active) => (active ? { runId: RUN, nodeId: NODE } : undefined)),
        ),
      awaitRunEnd: () => Deferred.await(fake.runEnded),
      record: (record) => Ref.update(fake.recorded, (all) => [...all, record]),
    });
  }),
);

const layerTest = ReadoutHub.layer.pipe(
  Layer.provideMerge(layerRuns),
  Layer.provideMerge(layerFake),
);

const subscribeFrames = (threadId: ThreadId) =>
  Effect.gen(function* () {
    const hub = yield* ReadoutHub.ReadoutHub;
    const frames = yield* Queue.unbounded<ReadoutFrame>();
    yield* hub.subscribe(threadId).pipe(
      Stream.runForEach((frame) => Queue.offer(frames, frame)),
      Effect.forkScoped,
    );
    return frames;
  });

const nextFrame = (frames: Queue.Queue<ReadoutFrame>) =>
  TestClock.adjust("250 millis").pipe(Effect.andThen(Queue.take(frames)));

// A fresh hub and fake per test: the run's end is one-shot.
const test = <A, E>(
  name: string,
  body: () => Effect.Effect<A, E, ReadoutHub.ReadoutHub | Fake | Scope.Scope>,
) => it.effect(name, () => body().pipe(Effect.scoped, Effect.provide(layerTest)));

describe("ReadoutHub", () => {
  test("a new viewer gets the running readouts, then one patch per window", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      yield* hub.update(THREAD, { id: "tests", title: "Tests", progress: { value: 1, max: 10 } });

      const frames = yield* subscribeFrames(THREAD);
      const snapshot = yield* Queue.take(frames);
      assert.strictEqual(snapshot.kind, "snapshot");
      assert.deepStrictEqual(
        snapshot.kind === "snapshot" ? snapshot.readouts.map((readout) => readout.id) : [],
        ["tests"],
      );

      // Three updates inside one window reach the viewer as one patch with the latest value.
      yield* hub.update(THREAD, { id: "tests", progress: { value: 2, max: 10 } });
      yield* hub.update(THREAD, { id: "tests", progress: { value: 3, max: 10 } });
      yield* hub.update(THREAD, { id: "tests", progress: { value: 4, max: 10 } });
      const patch = yield* nextFrame(frames);
      assert.strictEqual(patch.kind, "patch");
      if (patch.kind !== "patch") return;
      assert.strictEqual(patch.upserts.length, 1);
      assert.strictEqual(patch.upserts[0]?.progress?.value, 4);
      assert.strictEqual(patch.upserts[0]?.title, "Tests");
      assert.strictEqual(yield* Queue.size(frames), 0);
    }));

  test("a readout that finishes is written once and leaves the live set", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      const fake = yield* Fake;
      const frames = yield* subscribeFrames(THREAD);
      yield* Queue.take(frames);

      yield* hub.update(THREAD, { id: "build", title: "Build" });
      const settled = yield* hub.update(THREAD, { id: "build", state: "done" });
      assert.strictEqual(settled.state, "done");

      const recorded = yield* Ref.get(fake.recorded);
      assert.strictEqual(recorded.length, 1);
      assert.deepStrictEqual(
        {
          runId: recorded[0]?.runId,
          nodeId: recorded[0]?.nodeId,
          state: recorded[0]?.readout.state,
        },
        { runId: RUN, nodeId: NODE, state: "done" },
      );
      assert.strictEqual(recorded[0]?.turnItemId, `turn-item:readout:${THREAD}:${RUN}:build`);

      const patch = yield* nextFrame(frames);
      assert.deepStrictEqual(patch, { kind: "patch", upserts: [], removed: ["build"] });
    }));

  test("readouts still running when the run ends are written as stopped", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      const fake = yield* Fake;
      yield* hub.update(THREAD, { id: "lint", progress: { value: 3 } });
      yield* Ref.set(fake.active, false);
      yield* Deferred.succeed(fake.runEnded, undefined);
      yield* TestClock.adjust("1 millis");

      const recorded = yield* Ref.get(fake.recorded);
      assert.deepStrictEqual(
        recorded.map((record) => [record.readout.id, record.readout.state]),
        [["lint", "stopped"]],
      );
      const error = yield* hub.update(THREAD, { id: "lint" }).pipe(Effect.flip);
      assert.strictEqual(error._tag, "ReadoutError");
    }));

  test("a thread holds a bounded number of running readouts", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      for (let index = 0; index < READOUT_MAX_RUNNING_PER_THREAD; index++) {
        yield* hub.update(THREAD, { id: `r${index}` });
      }
      const error = yield* hub.update(THREAD, { id: "one-too-many" }).pipe(Effect.flip);
      assert.include(error.message, `${READOUT_MAX_RUNNING_PER_THREAD}`);
      // Updating one that already runs is still fine.
      yield* hub.update(THREAD, { id: "r0", detail: "still here" });
    }));

  test("a readout shown only while live leaves without being written", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      const fake = yield* Fake;
      const frames = yield* subscribeFrames(THREAD);
      yield* Queue.take(frames);

      yield* hub.update(THREAD, { id: "cmd-a", progress: { value: 1 } }, { ephemeral: true });
      yield* hub.update(THREAD, { id: "cmd-b", progress: { value: 1 } }, { ephemeral: true });
      yield* hub.update(THREAD, { id: "tests" });
      yield* nextFrame(frames);

      yield* hub.discard(THREAD, "cmd-a");
      yield* hub.discard(THREAD, "never-shown");
      assert.deepStrictEqual(yield* nextFrame(frames), {
        kind: "patch",
        upserts: [],
        removed: ["cmd-a"],
      });

      yield* Deferred.succeed(fake.runEnded, undefined);
      yield* TestClock.adjust("1 millis");
      assert.deepStrictEqual(
        (yield* Ref.get(fake.recorded)).map((record) => record.readout.id),
        ["tests"],
      );
      const patch = yield* nextFrame(frames);
      assert.sameMembers(patch.kind === "patch" ? [...patch.removed] : [], ["cmd-b", "tests"]);
    }));

  test("viewers see only their own thread's readouts", () =>
    Effect.gen(function* () {
      const hub = yield* ReadoutHub.ReadoutHub;
      const frames = yield* subscribeFrames(OTHER_THREAD);
      assert.deepStrictEqual(yield* Queue.take(frames), { kind: "snapshot", readouts: [] });
      yield* hub.update(THREAD, { id: "tests" });
      yield* TestClock.adjust("1 second");
      assert.strictEqual(yield* Queue.size(frames), 0);
    }));
});
