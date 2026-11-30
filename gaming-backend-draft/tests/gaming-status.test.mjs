import assert from "node:assert/strict";
import test from "node:test";

let handler;
const env = new Map();
globalThis.Deno = {
  serve(callback) {
    handler = callback;
  },
  env: { get: (name) => env.get(name) },
};
await import("../supabase/functions/gaming-status/index.ts");

const url = "http://127.0.0.1/gaming?restaurant=fixture";

test("reports disabled without attempting a backend request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected API call");
  });
  const response = await handler(new Request(url));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { available: false });
  assert.equal(fetch.mock.callCount(), 0);
});

test("rejects non-read methods and malformed slugs", async () => {
  assert.equal((await handler(new Request(url, { method: "POST" }))).status, 405);
  assert.equal((await handler(new Request(url + "%2Fbad"))).status, 400);
});

test("uses the server RPC and fails closed on upstream errors", async (t) => {
  env.set("MENU_WAVE_GAMING_STATUS_ENABLED", "true");
  env.set("SUPABASE_URL", "http://127.0.0.1:54321");
  env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  const fetch = t.mock.method(globalThis, "fetch", async (target, options) => {
    assert.equal(target.pathname, "/rest/v1/rpc/menu_wave_gaming_status");
    assert.deepEqual(JSON.parse(options.body), { restaurant_slug: "fixture" });
    return Response.json(true);
  });
  assert.deepEqual(await (await handler(new Request(url))).json(), { available: true });
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  const failed = await handler(new Request(url));
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { available: false });
});
