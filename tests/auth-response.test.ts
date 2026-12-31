import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createServerClient } from "@supabase/ssr";
import { authErrorMessage, supabaseFetch } from "../lib/auth-response";

const html = (status: number) =>
  new Response("<!doctype html><title>Gateway error</title>", {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

const credentials = {
  email: "student@example.invalid",
  password: "test-secret",
};

function setup(t: TestContext, ...responses: Response[]) {
  const network = t.mock.method(globalThis, "fetch", async () => {
    const response = responses.shift();
    if (!response) throw new Error("Unexpected request");
    return response;
  });
  const warnings = t.mock.method(console, "warn", () => {});
  const cookies = t.mock.fn();
  const client = createServerClient("https://test.supabase.co", "test-key", {
    global: { fetch: supabaseFetch },
    cookies: { getAll: () => [], setAll: cookies },
  });
  return { client, network, warnings, cookies };
}

test("a temporary HTML page recovers on the second password request and sets session cookies", async (t) => {
  const { client, network, warnings, cookies } = setup(
    t,
    html(200),
    Response.json({
      access_token: "test-token",
      refresh_token: "test-refresh",
      expires_in: 3600,
      token_type: "bearer",
      user: { id: "student" },
    }),
  );
  const { data, error } = await client.auth.signInWithPassword(credentials);
  assert.equal(error, null);
  assert.equal(data.user?.id, "student");
  assert.equal(cookies.mock.callCount(), 1);
  assert.equal(network.mock.callCount(), 2);
  assert.doesNotMatch(
    JSON.stringify(warnings.mock.calls),
    /test-secret|student@|test-key/,
  );
});

test("repeated gateway pages stop after one retry with a safe message", async (t) => {
  const { client, network, cookies } = setup(t, html(503), html(502));
  const { error } = await client.auth.signInWithPassword(credentials);
  assert.ok(error);
  assert.match(authErrorMessage(error), /try again in a minute/i);
  assert.equal(network.mock.callCount(), 2);
  assert.equal(cookies.mock.callCount(), 0);
});

for (const [status, message] of [
  [403, /try again in a minute/i],
  [429, /too many attempts/i],
  [307, /try again in a minute/i],
] as const) {
  test(`HTML ${status} is not retried or displayed`, async (t) => {
    const { client, network } = setup(t, html(status));
    const { error } = await client.auth.signInWithPassword(credentials);
    assert.ok(error);
    assert.match(authErrorMessage(error), message);
    assert.equal(network.mock.callCount(), 1);
  });
}

test("invalid credentials remain distinguishable from outages and are never retried", async (t) => {
  const { client, network } = setup(
    t,
    Response.json(
      { error_code: "invalid_credentials", msg: "Invalid login credentials" },
      { status: 400 },
    ),
  );
  const { error } = await client.auth.signInWithPassword(credentials);
  assert.ok(error);
  assert.match(authErrorMessage(error), /incorrect email or password/i);
  assert.equal(network.mock.callCount(), 1);
});

test("a non-JSON password reset failure is sanitized without resending email", async (t) => {
  const { client, network } = setup(t, html(403));
  const { error } = await client.auth.resetPasswordForEmail(credentials.email);
  assert.ok(error);
  assert.match(error.message, /Unexpected token/);
  assert.match(authErrorMessage(error), /try again in a minute/i);
  assert.equal(network.mock.callCount(), 1);
});
