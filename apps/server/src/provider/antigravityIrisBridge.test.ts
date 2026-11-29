// @effect-diagnostics-next-line nodeBuiltinImport:off - Local mock upstream HTTP server for bridge test.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";

import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  acquireAntigravityIrisBridge,
  jwtExpiresAtMs,
  parseAuthCommand,
} from "./antigravityIrisBridge.ts";

async function postJson(urlString: string, headers: Record<string, string>, body: unknown) {
  const payload = JSON.stringify(body);
  return new Promise<{ status: number; json: unknown }>((resolve, reject) => {
    const req = NodeHttp.request(
      urlString,
      {
        method: "POST",
        headers: { ...headers, "content-length": String(Buffer.byteLength(payload)) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          try {
            resolve({
              status: res.statusCode ?? 0,
              json: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown,
            });
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on("error", reject);
    req.end(payload);
  });
}

describe("antigravityIrisBridge", () => {
  it("parses simple auth commands with quotes", () => {
    expect(parseAuthCommand("fleet iris-token")).toEqual(["fleet", "iris-token"]);
    expect(parseAuthCommand(`env -u FOO 'fleet' "iris-token"`)).toEqual([
      "env",
      "-u",
      "FOO",
      "fleet",
      "iris-token",
    ]);
    expect(parseAuthCommand("   ")).toBeNull();
  });

  it("reads JWT exp claims in milliseconds", () => {
    const payload = Buffer.from(JSON.stringify({ exp: 1_900_000_000 })).toString("base64url");
    expect(jwtExpiresAtMs(`hdr.${payload}.sig`)).toBe(1_900_000_000_000);
    expect(jwtExpiresAtMs("opaque-token")).toBeUndefined();
  });

  it.effect("proxies CCPA requests with bearer auth and retries once after 401", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const seen: Array<{ path: string; auth: string | undefined; body: string }> = [];
        const upstream = yield* Effect.acquireRelease(
          Effect.promise(
            () =>
              new Promise<NodeHttp.Server>((resolve) => {
                const srv = NodeHttp.createServer((req, res) => {
                  const chunks: Buffer[] = [];
                  req.on("data", (chunk: Buffer) => chunks.push(chunk));
                  req.on("end", () => {
                    const body = Buffer.concat(chunks).toString("utf8");
                    seen.push({ path: req.url ?? "", auth: req.headers.authorization, body });
                    if (req.headers.authorization === "Bearer stale-token") {
                      res.writeHead(401, { "content-type": "application/json" });
                      res.end(JSON.stringify({ error: "expired" }));
                      return;
                    }
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ok: true }));
                  });
                });
                srv.listen(0, "127.0.0.1", () => resolve(srv));
              }),
          ),
          (srv) =>
            Effect.promise(
              () =>
                new Promise<void>((resolve) => {
                  srv.close(() => resolve());
                }),
            ),
        );
        const upstreamPort = (upstream.address() as NodeNet.AddressInfo).port;

        let tokenCalls = 0;
        const bridge = yield* acquireAntigravityIrisBridge({
          upstreamEndpoint: `http://127.0.0.1:${upstreamPort}/antigravity`,
          fetchToken: async () => {
            tokenCalls++;
            return tokenCalls === 1 ? "stale-token" : "fresh-token";
          },
        });
        const { status, json } = yield* Effect.promise(() =>
          postJson(
            `${bridge.endpoint}/v1internal:loadCodeAssist`,
            {
              "content-type": "application/json",
              authorization: "Bearer lathe-proxy-sentinel",
            },
            { metadata: { ideType: "ANTIGRAVITY" } },
          ),
        );
        expect(status).toBe(200);
        expect(json).toEqual({ ok: true });
        expect(tokenCalls).toBe(2);
        expect(seen).toEqual([
          {
            path: "/antigravity/v1internal:loadCodeAssist",
            auth: "Bearer stale-token",
            body: JSON.stringify({ metadata: { ideType: "ANTIGRAVITY" } }),
          },
          {
            path: "/antigravity/v1internal:loadCodeAssist",
            auth: "Bearer fresh-token",
            body: JSON.stringify({ metadata: { ideType: "ANTIGRAVITY" } }),
          },
        ]);
      }),
    ),
  );
});
