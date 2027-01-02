/** Accept only Supabase publishable (or legacy anon) keys, never secret/service keys. */
export function isPublishableKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  try {
    const parts = key.split(".");
    return parts.length === 3 &&
      JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role === "anon";
  } catch {
    return false;
  }
}

export function readConfig(env = process.env) {
  let url;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
  } catch {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL to your Supabase project URL.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!(url.protocol === "https:" || (url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use HTTPS for Supabase, or HTTP on loopback for local development.");
  }
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!isPublishableKey(key)) {
    throw new Error("Set a Supabase publishable or legacy anon key; privileged keys are not allowed.");
  }
  const email = env.JEERA_MCP_EMAIL?.trim();
  const password = env.JEERA_MCP_PASSWORD;
  if (!email || !password) {
    throw new Error("Set JEERA_MCP_EMAIL and JEERA_MCP_PASSWORD for an existing JEERA account.");
  }
  const mode = env.JEERA_MCP_ENABLE_WRITES ?? "false";
  if (!["true", "false"].includes(mode)) {
    throw new Error("JEERA_MCP_ENABLE_WRITES must be true or false.");
  }
  return { url: url.href, key, email, password, writes: mode === "true" };
}
