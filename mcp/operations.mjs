// Only fixed tables/columns are exposed here. The caller must supply a signed-in,
// non-service-role Supabase client. PostgreSQL RLS, grants and triggers govern access.
const projectFields = "id,workspace_id,team_id,key,name,description,lead_id,status,starts_on,due_on,tags,created_at,updated_at";
const issueFields = "id,project_id,issue_key,type,parent_id,title,description,acceptance_criteria,status,priority,assignee_id,reporter_id,story_points,effort_hours,labels,starts_on,due_on,created_at,updated_at,completed_at";
const todoFields = "id,workspace_id,title,completed,created_at,updated_at";
const commentFields = "id,issue_id,author_id,body,created_at";

export class OperationError extends Error {}

function check({ data, error }) {
  if (error) {
    // Database messages can explain hierarchy, assignment and policy failures.
    // Do not return details, hints, request headers, or auth credentials.
    if (error.code === "PGRST116" || error.code === "42501")
      throw new OperationError("Record not found or access denied.");
    if (error.code === "23503")
      throw new OperationError("Referenced record is missing or the issue hierarchy is invalid.");
    if (error.code === "23514")
      throw new OperationError("The value violates a JEERA database constraint.");
    if (error.code === "23505")
      throw new OperationError("A record with that unique value already exists.");
    if (error.code === "P0001")
      throw new OperationError("JEERA rejected the operation: " + error.message);
    throw new OperationError("JEERA could not complete the operation.");
  }
  return data;
}

async function page(query, { limit = 25, offset = 0 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isInteger(offset) || offset < 0 || offset > 1000000)
    throw new OperationError("Invalid pagination.");
  // Fetch one extra item to determine if the page has a successor.
  const items = check(await query.range(offset, offset + limit)) ?? [];
  return {
    items: items.slice(0, limit),
    next_offset: items.length > limit ? offset + limit : null,
  };
}

function defined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

const issueEditable = ["title", "description", "acceptance_criteria", "status", "priority",
  "assignee_id", "story_points", "effort_hours", "labels", "starts_on", "due_on"];
const projectCreatable = ["workspace_id", "key", "name", "description", "status",
  "starts_on", "due_on", "tags"];

function allowedFields(values, allowed) {
  for (const key of Object.keys(values)) {
    if (!allowed.includes(key)) throw new OperationError("Unsupported field: " + key);
  }
  return defined(values);
}

export function createOperations(client, userId, { writes = false } = {}) {
  function assertWrite() {
    if (!writes) throw new OperationError("MCP writes are disabled.");
  }

  async function listWorkspaces(args = {}) {
    return page(client.from("workspace_members")
      .select("workspace_id,role,workspaces(name,story_points)")
      .eq("user_id", userId).eq("active", true)
      .order("created_at").order("workspace_id"), args);
  }

  async function listTeams({ workspace_id, ...paging }) {
    return page(client.from("teams")
      .select("id,workspace_id,name,description,tags,skills,capacity,published")
      .eq("workspace_id", workspace_id).order("name").order("id"), paging);
  }

  async function listProjects({ workspace_id, team_id, personal_only, status, ...paging }) {
    let query = client.from("projects").select(projectFields).eq("workspace_id", workspace_id);
    if (team_id) query = query.eq("team_id", team_id);
    if (personal_only) query = query.is("team_id", null);
    if (status) query = query.eq("status", status);
    return page(query.order("name").order("id"), paging);
  }

  async function listIssues({ project_id, status, type, assignee_id, assigned_to_me, issue_key, ...paging }) {
    let query = client.from("issues").select(issueFields).eq("project_id", project_id);
    if (status) query = query.eq("status", status);
    if (type) query = query.eq("type", type);
    if (issue_key) query = query.eq("issue_key", issue_key);
    if (assigned_to_me) query = query.eq("assignee_id", userId);
    else if (assignee_id) query = query.eq("assignee_id", assignee_id);
    return page(query.order("updated_at", { ascending: false }).order("id"), paging);
  }

  async function getIssue({ issue_id }) {
    return check(await client.from("issues").select(issueFields).eq("id", issue_id).single());
  }

  async function listComments({ issue_id, ...paging }) {
    return page(client.from("issue_comments").select(commentFields)
      .eq("issue_id", issue_id).order("created_at").order("id"), paging);
  }

  async function listSprints({ project_id, ...paging }) {
    return page(client.from("sprints").select("id,project_id,name,starts_on,ends_on,status")
      .eq("project_id", project_id).order("starts_on", { ascending: false }).order("id"), paging);
  }

  async function listSprintIssues({ project_id, sprint_id, ...paging }) {
    return page(client.from("sprint_issues")
      .select("issue_id,issues(id,issue_key,title,type,status,priority,assignee_id)")
      .eq("project_id", project_id).eq("sprint_id", sprint_id).order("issue_id"), paging);
  }

  async function listTodos({ workspace_id, completed, ...paging }) {
    let query = client.from("personal_todos").select(todoFields)
      .eq("workspace_id", workspace_id).eq("user_id", userId);
    if (completed !== undefined) query = query.eq("completed", completed);
    return page(query.order("created_at", { ascending: false }).order("id"), paging);
  }

  async function listAssignments({ workspace_id, ...paging }) {
    return page(client.from("assignments")
      .select("id,title,description,type,deadline,max_marks,published_at")
      .eq("workspace_id", workspace_id).order("deadline").order("id"), paging);
  }

  async function createProject({ team_id, ...fields }) {
    assertWrite();
    let lead_id = userId;
    if (team_id) {
      const teamLead = check(await client.from("team_members")
        .select("user_id").eq("team_id", team_id).eq("role", "lead").single());
      lead_id = teamLead.user_id;
    }
    return check(await client.from("projects")
      .insert({ ...allowedFields(fields, projectCreatable), team_id: team_id ?? null, lead_id })
      .select(projectFields).single());
  }

  async function createIssue(args) {
    assertWrite();
    const values = allowedFields(args, [...issueEditable, "project_id", "type", "parent_id"]);
    return check(await client.from("issues").insert(values).select(issueFields).single());
  }

  async function updateIssue({ issue_id, ...fields }) {
    assertWrite();
    const patch = allowedFields(fields, issueEditable);
    if (Object.keys(patch).length === 0) throw new OperationError("Provide at least one field to update.");
    // No project/identity/reporter columns are accepted by the MCP tool schema.
    return check(await client.from("issues").update(patch).eq("id", issue_id).select(issueFields).single());
  }

  async function addComment({ issue_id, body }) {
    assertWrite();
    return check(await client.from("issue_comments")
      .insert({ issue_id, body }).select(commentFields).single());
  }

  async function createTodo({ workspace_id, title }) {
    assertWrite();
    return check(await client.from("personal_todos")
      .insert({ workspace_id, title }).select(todoFields).single());
  }

  async function updateTodo({ todo_id, title, completed }) {
    assertWrite();
    const patch = defined({ title, completed });
    if (Object.keys(patch).length === 0) throw new OperationError("Provide title or completed.");
    return check(await client.from("personal_todos")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", todo_id).eq("user_id", userId).select(todoFields).single());
  }

  return {
    listWorkspaces, listTeams, listProjects, listIssues, getIssue, listComments,
    listSprints, listSprintIssues, listTodos, listAssignments,
    createProject, createIssue, updateIssue, addComment, createTodo, updateTodo,
  };
}
