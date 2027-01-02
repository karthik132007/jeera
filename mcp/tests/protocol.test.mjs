import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../tools.mjs";

function stub({ revoked = false } = {}) {
  let count = 0;
  return {
    get count() { return count; },
    auth: { getUser: async () => revoked ? { error: new Error("expired") } : { data: { user: { id: "me" } } } },
    from() {
      count++;
      const query = { then(resolve, reject) { return Promise.resolve({ data: [{ workspace_id: "w" }], error: null }).then(resolve, reject); } };
      for (const name of ["select", "eq", "order", "range", "single", "insert", "update"])
        query[name] = () => query;
      return query;
    },
  };
}
async function connect(t, supabase, writes = false) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer(supabase, "me", { writes });
  const client = new Client({ name: "jeera-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

test("MCP lists read-only tools; tool call returns paginated JSON", async (t) => {
  const supabase = stub();
  const client = await connect(t, supabase);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 10);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  const response = await client.callTool({ name: "jeera_list_workspaces", arguments: {} });
  assert.equal(response.isError, undefined);
  assert.deepEqual(JSON.parse(response.content[0].text), { items: [{ workspace_id: "w" }], next_offset: null });
});

test("opt-in exposes write tools; invalid schema cannot perform a mutation", async (t) => {
  const supabase = stub();
  const client = await connect(t, supabase, true);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 16);
  const update = tools.find((tool) => tool.name === "jeera_update_issue");
  assert.equal(update.annotations.readOnlyHint, false);
  const response = await client.callTool({
    name: "jeera_update_issue",
    arguments: { issue_id: "not-a-uuid", status: "INVALID" },
  });
  assert.equal(response.isError, true);
  assert.equal(supabase.count, 0);
});

test("revoked user cannot query JEERA data", async (t) => {
  const supabase = stub({ revoked: true });
  const client = await connect(t, supabase);
  const result = await client.callTool({ name: "jeera_list_workspaces", arguments: {} });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /session expired/i);
  assert.equal(supabase.count, 0);
});
