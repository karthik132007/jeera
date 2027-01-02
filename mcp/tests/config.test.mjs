import test from "node:test";
import assert from "node:assert/strict";
import { readConfig, isPublishableKey } from "../config.mjs";
const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  JEERA_MCP_EMAIL: "student@example.com",
  JEERA_MCP_PASSWORD: "test-password",
};
const jwt = (role) => "header." + Buffer.from(JSON.stringify({ role })).toString("base64url") + ".sig";
test("publishable and legacy anon keys accepted; privileged and malformed keys rejected", () => {
  assert.equal(isPublishableKey("sb_publishable_example"), true);
  assert.equal(isPublishableKey(jwt("anon")), true);
  for (const value of ["sb_secret_example", jwt("service_role"), jwt("authenticated"), "not-a-key"])
    assert.equal(isPublishableKey(value), false);
});
test("local config defaults to read-only; explicit true enables writes", () => {
  assert.equal(readConfig(env).writes, false);
  assert.equal(readConfig({ ...env, JEERA_MCP_ENABLE_WRITES: "true" }).writes, true);
  assert.throws(() => readConfig({ ...env, JEERA_MCP_ENABLE_WRITES: "yes" }), /true or false/);
});
test("credentials cannot be sent over insecure non-loopback HTTP", () => {
  assert.throws(() => readConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "http://example.org" }), /HTTPS/);
  assert.throws(() => readConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://user:pass@example.org" }), /HTTPS/);
  assert.equal(readConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }).url, "http://127.0.0.1:54321/");
});
test("credentials are required and secret keys are rejected", () => {
  assert.throws(() => readConfig({ ...env, JEERA_MCP_PASSWORD: "" }), /existing JEERA account/);
  assert.throws(() => readConfig({ ...env, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("service_role") }), /privileged keys/);
});
