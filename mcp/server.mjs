import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createClient } from "@supabase/supabase-js";
import { readConfig } from "./config.mjs";
import { createServer } from "./tools.mjs";

async function main() {
  let config;
  try {
    config = readConfig();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: config.email,
    password: config.password,
  });
  if (error || !data.user || !data.session) {
    console.error("JEERA sign-in failed. Check credentials, Supabase settings and account status.");
    process.exit(1);
  }
  const server = createServer(client, data.user.id, { writes: config.writes });
  const transport = new StdioServerTransport();
  process.stdin.once("end", () => { void client.auth.stopAutoRefresh(); });
  await server.connect(transport);
}

main().catch(() => {
  // Stdout is reserved for MCP messages. Never dump auth responses or config.
  console.error("JEERA MCP startup failed. Check connection and configuration.");
  process.exit(1);
});
