# JEERA

JEERA is a project management workspace for engineering teams. Plan work from Epic to Subtask, run delivery on a Kanban board, link GitHub activity, and review team submissions in one place.

The application is a single Next.js App Router codebase. Server components and server actions perform every database and authentication call, so the browser never talks to PostgreSQL directly.

## Local development

You need Node.js 22 or later. For local Supabase you also need Docker and the Supabase CLI. You can use a hosted Supabase project instead.

1. Run `npm ci`.
2. Run `supabase start` and `supabase db reset` for a local instance. Use `supabase status` to obtain its URL and keys. For a hosted project, link it with `supabase link --project-ref YOUR_PROJECT_REF` and run `supabase db push`.
3. Copy `.env.example` to `.env.local` and provide the Supabase URL, publishable key, and server-only service role key. Set `APP_URL` if you change the development origin.
4. Run `npm run dev` and open `http://localhost:3000`.
5. For a local sample workspace, set `JEERA_SEED_PASSWORD` in `.env.local` and run `npm run seed`. The script accepts loopback Supabase hosts and prints the test account emails.

## Accounts and workspaces

Open the landing page and choose **Sign up free**. Enter your name, email, and password to create an account, and you are signed in immediately. No email confirmation is required.

JEERA opens in the **Personal Workspace** by default. Student signups and sign-ins use the main auth pages, and every new account joins the shared class workspace automatically as a **student**. Students can form teams, create projects, and invite classmates to their team. Personal projects work in the Personal Workspace with the same Kanban board, backlog, sprints, and task hierarchy as team projects; create one from **Projects → New project**. Once a student joins a team, the workspace switcher in the sidebar lists that team so they can jump to its team workspace.

Mentors use the **Mentor login** link in the site footer. Mentor accounts are managed by the workspace operator; to promote a registered account, run:

```sql
update public.workspace_members
set role = 'mentor'
where email = 'mentor@example.com';
```

Mentors land on the mentor dashboard and can invite students, manage workspace settings, and review every team. Invitations stay tied to verified email addresses.

Signups create the account server-side as confirmed using `SUPABASE_SERVICE_ROLE_KEY` and sign the user in immediately, skipping email verification. Existing unverified accounts are confirmed automatically on their next sign-in. Without the service role key, signup relies on Supabase Auth email confirmation.

## MCP integration

JEERA includes an optional local Model Context Protocol (MCP) server for AI clients. It uses your normal JEERA account and existing Supabase permissions, with write tools disabled by default. See [MCP setup and tools](mcp/README.md) for configuration, supported operations, and verification.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The tests apply every migration to embedded PostgreSQL and exercise role escalation prevention, project privacy, invitation redemption, membership decisions, hierarchy validation, issue updates, file access, submission versions, grading, and idempotent GitHub delivery. The harness supplies the small Auth and Storage schemas needed by the migrations. Hosted Supabase Auth, Storage, and live GitHub delivery need credentialed integration checks.

## Deploying to Vercel

Import the repository into Vercel and add the variables from `.env.example` to the project settings. Set `APP_URL` to the production origin, apply migrations with `supabase db push`, and allowlist `/auth/confirm` in Supabase Auth. The app uses only standard Next.js server rendering and server actions, so no separate backend service is required. See [Deployment and acceptance checks](docs/deployment.md).

## Documentation

- [Implementation plan and feature checklist](docs/implementation.md)
- [Database relationships and authorization](docs/database.md)
- [GitHub App setup](docs/github.md)
- [Deployment and acceptance checks](docs/deployment.md)
