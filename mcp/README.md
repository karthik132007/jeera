# JEERA MCP server

An optional, local Model Context Protocol (MCP) server for AI clients such as Codex,
Claude Desktop and other stdio-compatible hosts. It connects to the same Supabase
project as JEERA and provides tools for navigating and updating engineering work.
It does not change the Next.js runtime, deploy a public HTTP endpoint, or require
new database migrations.

## Setup

1. Set up JEERA and apply all migrations as described in the main README. Open JEERA
   and sign in at least once to establish your workspace membership.
2. From the repository root, run:

   ```sh
   cd mcp
   npm install
   cp .env.example .env.local
   chmod 600 .env.local
   ```

   Use Node.js 22.9 or later (a currently supported LTS release is recommended).
   The MCP package is isolated from the application's dependencies; its first
   installation generates its own package-lock.json for reproducible installs.
3. Edit `mcp/.env.local` with the same Supabase URL and **publishable** (or legacy
   **anon**) key used in JEERA, plus the email and password of your existing
   JEERA account. Do not copy the service-role or secret key. The file is ignored
   by Git. Keep write access disabled until you need it.
4. Add the server to your MCP client, using absolute paths:

   ```json
   {
     "mcpServers": {
       "jeera": {
         "command": "node",
         "args": [
           "--env-file=/absolute/path/to/jeera/mcp/.env.local",
           "/absolute/path/to/jeera/mcp/server.mjs"
         ]
       }
     }
   }
   ```

   This uses standard stdio: stdout is reserved exclusively for MCP messages.
   Use the executable's absolute path if your desktop client cannot locate Node.
   Do not launch through npm in a stdio host because npm may write its own output.

   For a terminal-only quick check, from the `mcp` folder run:

   ```sh
   npm test
   npm run test:protocol
   npx @modelcontextprotocol/inspector node --env-file=.env.local server.mjs
   ```

   In Inspector, connect, list tools, and call `jeera_list_workspaces`.

## Tools

| Name | Purpose | Mode |
| --- | --- | --- |
| `jeera_list_workspaces` | Active workspaces, roles, allowed story points | Read |
| `jeera_list_teams` | Visible teams in a workspace | Read |
| `jeera_list_projects` | Visible projects, optionally filtered by team/status | Read |
| `jeera_list_issues` | Project issues, with type/status/assignee/key filters | Read |
| `jeera_get_issue` | Issue details by UUID | Read |
| `jeera_list_issue_comments` | Accessible issue comments | Read |
| `jeera_list_sprints` | Project sprint dates and status | Read |
| `jeera_list_sprint_issues` | Issues belonging to a sprint | Read |
| `jeera_list_todos` | Your personal todos | Read |
| `jeera_list_assignments` | Assignments visible under your account's permissions | Read |
| `jeera_create_project` | Personal or authorized team project | Write |
| `jeera_create_issue` | Create an epic, story, task or subtask | Write |
| `jeera_update_issue` | Edit specified fields or move an issue on the board | Write |
| `jeera_add_issue_comment` | Add an issue comment | Write |
| `jeera_create_todo` | Create your personal todo | Write |
| `jeera_update_todo` | Rename or complete/reopen your personal todo | Write |

Lists are paginated. Supply `limit` (1–100, default 25) and the returned
`next_offset` for the next page. A null offset means no following page.
Use workspace and project UUIDs returned by tools rather than guessing IDs.

### Example requests

- “List my active JEERA projects and show all blocked issues in my capstone.”
- “Summarize the issues assigned to me in the current sprint.”
- “List my outstanding assignments and personal todos.”
- “Create an epic for the API redesign, then create a story under it.”
- “Move the issue I selected to In Review and add a comment summarizing what changed.”

For writes, set `JEERA_MCP_ENABLE_WRITES=true` and restart your MCP client. Write
tools are not registered while disabled. No delete tools, raw SQL, user/role
administration, grading, or assignment submission tools are exposed. Tool
annotations and instructions are advisory; use your MCP client's per-call
approval settings for consequential changes.

## Authentication and authorization

The server signs into Supabase with the configured JEERA account and keeps its
session in process memory, with refresh enabled. It verifies the signed-in user
before each tool call. Data queries and mutations use the user's JWT and
Supabase's **existing RLS policies** and database triggers (issue numbering,
hierarchy, story points, assignee permissions, private workspace/project
visibility). No privileged client, public listener or generic database tool is
created. The server refuses secret/service-role keys and non-loopback HTTP URLs.

The server does not auto-enroll new users; sign into JEERA through its normal
onboarding first. Its scope is the configured account's actual workspace
permissions, so mentors may have broader visibility than students. One server
process uses one account; do not share credentials, env files, or a live server
process between users. Treat descriptions/comments as untrusted content.
Passwords are local environment variables: only use a trusted MCP client and
protect its configuration. Revoke credentials through Supabase Auth if needed.

## Verification

`npm test` exercises configuration, query scoping, pagination, writes-disabled,
allowed mutation fields, authorization error handling and partial updates using a
mocked database client. `npm run test:protocol` tests actual SDK MCP tool
discovery and calls with an in-memory transport.

A live integration check requires a migrated Supabase test project:

1. Sign in as a test student. List workspaces and find your personal project.
2. Confirm another student's personal project and issues are not accessible.
3. Enable writes. Create an epic/story/task/subtask hierarchy in your own project,
   and confirm JEERA displays it with database-generated issue keys.
4. With a regular assignee account, verify that permitted status moves work and
   unauthorized edits fail. With a lead, verify issue editing.
5. Add a comment and create/complete a todo, confirming both appear in JEERA.
6. Disable writes and reconnect; verify the six mutation tools no longer appear.

This is a local stdio integration, not a hosted multi-user MCP service. Remote
MCP clients would require a separately designed HTTPS/Streamable HTTP transport
with per-user authentication, token lifecycle, origin controls and deployment
configuration.
