import test from "node:test";
import assert from "node:assert/strict";
import { createOperations, OperationError } from "../operations.mjs";

// Record the exact queries sent to Supabase. The existing JEERA migration tests
// cover the permissions and trigger behavior; these tests cover the MCP adapter.
function fakeClient(responses = []) {
  const calls = [];
  const client = {
    from(table) {
      const query = {
        then(resolve, reject) {
          return Promise.resolve(responses.shift() ?? { data: [], error: null }).then(resolve, reject);
        },
      };
      calls.push(["from", table]);
      for (const op of ["select", "eq", "is", "order", "range", "single", "insert", "update"]) {
        query[op] = (...args) => { calls.push([op, ...args]); return query; };
      }
      return query;
    },
  };
  return { client, calls };
}
const ok = (data) => ({ data, error: null });

test("workspace lookup scopes to the active signed-in user", async () => {
  const { client, calls } = fakeClient([ok([{ workspace_id: "w" }])]);
  const result = await createOperations(client, "me").listWorkspaces();
  assert.deepEqual(result, { items: [{ workspace_id: "w" }], next_offset: null });
  assert.ok(calls.some((c) => c[0] === "eq" && c[1] === "user_id" && c[2] === "me"));
  assert.ok(calls.some((c) => c[0] === "eq" && c[1] === "active" && c[2] === true));
  assert.deepEqual(calls.at(-1), ["range", 0, 25]);
});

test("pagination has stable offsets and rejects invalid limits", async () => {
  const { client, calls } = fakeClient([ok([{ id: "1" }, { id: "2" }, { id: "3" }])]);
  const api = createOperations(client, "me");
  assert.deepEqual(await api.listProjects({ workspace_id: "w", limit: 2, offset: 5 }), {
    items: [{ id: "1" }, { id: "2" }], next_offset: 7,
  });
  assert.deepEqual(calls.at(-1), ["range", 5, 7]);
  await assert.rejects(api.listProjects({ workspace_id: "w", limit: 101 }), /pagination/i);
});

test("project and issue list filters are scoped; personal projects use SQL null", async () => {
  const { client, calls } = fakeClient();
  const api = createOperations(client, "me");
  await api.listProjects({ workspace_id: "w", personal_only: true, status: "Active" });
  assert.ok(calls.some((c) => JSON.stringify(c) === JSON.stringify(["is", "team_id", null])));
  await api.listIssues({ project_id: "p", assigned_to_me: true, issue_key: "PRJ-2", status: "To Do" });
  for (const filter of [["eq", "project_id", "p"], ["eq", "assignee_id", "me"], ["eq", "issue_key", "PRJ-2"]])
    assert.ok(calls.some((c) => JSON.stringify(c) === JSON.stringify(filter)));
});

test("all write operations fail closed by default", async () => {
  const { client, calls } = fakeClient();
  const api = createOperations(client, "me");
  for (const operation of ["createProject", "createIssue", "updateIssue", "addComment", "createTodo", "updateTodo"])
    await assert.rejects(api[operation]({}), /writes are disabled/i);
  assert.equal(calls.length, 0);
});

test("partial issue patch keeps omitted fields unchanged and permits explicit null", async () => {
  const { client, calls } = fakeClient([ok({ id: "i" })]);
  await createOperations(client, "me", { writes: true }).updateIssue({
    issue_id: "i", assignee_id: null, status: "Done", description: undefined,
  });
  assert.deepEqual(calls.find((c) => c[0] === "update"), ["update", { assignee_id: null, status: "Done" }]);
  assert.ok(calls.some((c) => c[0] === "eq" && c[1] === "id" && c[2] === "i"));
});

test("issue creation leaves issue numbering and author attribution to the database", async () => {
  const { client, calls } = fakeClient([ok({ id: "i", issue_key: "PRJ-1" })]);
  const input = { project_id: "p", title: "Create API", type: "task", parent_id: "story" };
  assert.equal((await createOperations(client, "me", { writes: true }).createIssue(input)).issue_key, "PRJ-1");
  assert.deepEqual(calls.find((c) => c[0] === "insert"), ["insert", input]);
});

test("project lead is derived from the signed-in user for personal projects", async () => {
  const { client, calls } = fakeClient([ok({ id: "personal" })]);
  await createOperations(client, "me", { writes: true }).createProject({ workspace_id: "w", key: "API", name: "API" });
  assert.deepEqual(calls.find((c) => c[0] === "insert"), ["insert", { workspace_id: "w", key: "API", name: "API", team_id: null, lead_id: "me" }]);
});

test("team project uses the existing team lead and lets RLS enforce permission", async () => {
  const { client, calls } = fakeClient([ok({ user_id: "lead" }), ok({ id: "team-project" })]);
  await createOperations(client, "me", { writes: true }).createProject({ workspace_id: "w", team_id: "t", key: "API", name: "API" });
  assert.deepEqual(calls.find((c) => c[0] === "insert"), ["insert", { workspace_id: "w", key: "API", name: "API", team_id: "t", lead_id: "lead" }]);
});

test("todo update scopes to current user and preserves completed=false", async () => {
  const { client, calls } = fakeClient([ok({ id: "todo" })]);
  await createOperations(client, "me", { writes: true }).updateTodo({ todo_id: "todo", completed: false });
  const patch = calls.find((c) => c[0] === "update")[1];
  assert.equal(patch.completed, false);
  assert.ok(!("title" in patch));
  assert.ok(calls.some((c) => c[0] === "eq" && c[1] === "user_id" && c[2] === "me"));
});

test("permission failures and invisible records are not reported as success", async () => {
  const { client } = fakeClient([
    { data: null, error: { code: "42501", message: "internal detail", details: "private" } },
    { data: null, error: { code: "PGRST116", message: "no rows" } },
  ]);
  const api = createOperations(client, "me", { writes: true });
  await assert.rejects(api.updateIssue({ issue_id: "i", status: "Done" }), (error) =>
    error instanceof OperationError && error.message === "Record not found or access denied.");
  await assert.rejects(api.getIssue({ issue_id: "i" }), /not found or access denied/i);
});

test("database hierarchy and trigger errors surface as tool errors", async () => {
  const { client } = fakeClient([
    { data: null, error: { code: "23503", message: "foreign key", details: "private" } },
    { data: null, error: { code: "P0001", message: "Only the assignee can move this issue" } },
  ]);
  const api = createOperations(client, "me", { writes: true });
  await assert.rejects(api.createIssue({ project_id: "p", type: "task" }), /hierarchy/i);
  await assert.rejects(api.updateIssue({ issue_id: "i", status: "Done" }), /Only the assignee/);
});

test("adapter rejects attempts to supply privileged or immutable fields", async () => {
  const { client, calls } = fakeClient();
  const api = createOperations(client, "me", { writes: true });
  await assert.rejects(api.createIssue({ reporter_id: "other" }), /unsupported field/i);
  await assert.rejects(api.updateIssue({ issue_id: "i", project_id: "other" }), /unsupported field/i);
  await assert.rejects(api.updateIssue({ issue_id: "i", reporter_id: "other" }), /unsupported field/i);
  assert.equal(calls.length, 0);
});
