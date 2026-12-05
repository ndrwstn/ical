import test from "node:test";
import assert from "node:assert/strict";

import { fetchJson, fetchText, request } from "../src/http.mjs";
import { createNominatimLookup } from "../src/nominatim.mjs";

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
    json: async () => JSON.parse(body),
    body: { cancel: async () => {} },
  };
}

function stubFetch(t, handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  t.after(() => {
    globalThis.fetch = original;
  });
}

test("request retries retryable statuses and returns the first success", async (t) => {
  const seen = [];
  stubFetch(t, async () => {
    seen.push("call");
    if (seen.length < 3) return response(403, "");
    return response(200, "ok");
  });
  const result = await request("https://example.test/feed", { baseDelayMs: 1 });
  assert.equal(await result.text(), "ok");
  assert.equal(seen.length, 3);
});

test("request honours Retry-After", async (t) => {
  let calls = 0;
  stubFetch(t, async () => {
    calls += 1;
    if (calls === 1) return response(429, "", { "retry-after": "0.01" });
    return response(200, "ok");
  });
  const started = Date.now();
  await request("https://example.test/feed", { baseDelayMs: 10_000 });
  assert.equal(calls, 2);
  // Retry-After (10ms) wins over the 10s base delay.
  assert.ok(Date.now() - started < 1_000);
});

test("request does not retry non-retryable statuses", async (t) => {
  let calls = 0;
  stubFetch(t, async () => {
    calls += 1;
    return response(404, "");
  });
  await assert.rejects(request("https://example.test/missing"), /404/);
  assert.equal(calls, 1);
});

test("request retries network errors and gives up after the attempt budget", async (t) => {
  let calls = 0;
  stubFetch(t, async () => {
    calls += 1;
    throw new Error("socket hang up");
  });
  await assert.rejects(request("https://example.test/feed", { attempts: 3, baseDelayMs: 1 }), /socket hang up/);
  assert.equal(calls, 3);
});

test("request passes a timeout signal to fetch", async (t) => {
  let signal;
  stubFetch(t, async (_url, init) => {
    signal = init.signal;
    return response(200, "ok");
  });
  await request("https://example.test/feed", { timeout: 1234 });
  assert.ok(signal instanceof AbortSignal);
});

test("fetchText and fetchJson decode the body", async (t) => {
  stubFetch(t, async (url) => response(200, url.endsWith(".json") ? '{"a":1}' : "hello"));
  assert.equal(await fetchText("https://example.test/page"), "hello");
  assert.deepEqual(await fetchJson("https://example.test/data.json"), { a: 1 });
});

test("nominatim lookups are serialized, cached, and fall back on failure", async (t) => {
  const calls = [];
  stubFetch(t, async (url) => {
    calls.push({ url, at: Date.now() });
    if (url.includes("unknown")) return response(500, "");
    return response(200, JSON.stringify([{ display_name: "Full Address, City" }]));
  });

  const lookup = createNominatimLookup({ minIntervalMs: 40, timeout: 500 });

  const [a, b] = await Promise.all([lookup("Venue A"), lookup("Venue B")]);
  assert.equal(a, "Full Address, City");
  assert.equal(b, "Full Address, City");
  assert.equal(calls.length, 2);
  assert.ok(calls[1].at - calls[0].at >= 35, "second lookup must wait for the rate limit");

  // Cached: no new HTTP request.
  await lookup("Venue A");
  assert.equal(calls.length, 2);

  assert.equal(await lookup("unknown venue"), "unknown venue");
  assert.equal(await lookup(""), "");
});
