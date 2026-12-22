# Deployment and acceptance checks

## Vercel

Import the repository as a Next.js project and set the variables from `.env.example` in the Vercel project settings. Only the Supabase URL and publishable key need the `NEXT_PUBLIC_` prefix. Set `APP_URL` to the canonical production origin.

Apply Supabase migrations with `supabase db push` before the first deployment and after every migration change. Set the Supabase Auth site URL to the deployed origin and allowlist `https://YOUR_DOMAIN/auth/confirm?flow=recovery`. Email confirmation is not required for signups; configure SMTP for password recovery emails. For cross-device recovery, set the recovery email template to this URL, replacing the origin.

All application routes and mutations run on the Next.js server. Do not expose the service role key to the browser; it is used only by server-side routes and scripts.

```text
https://YOUR_DOMAIN/auth/confirm?token_hash={{ .TokenHash }}&type=recovery
```

The `jeera-files` bucket and notification publication are configured in SQL. Use a hosting request-body limit compatible with your expected file sizes. The application accepts up to 10 MB per file and five files per request. On Vercel the plan's function payload limit sets the ceiling. Configure a daily HTTPS GET or POST to `/api/deadlines` with the header `Authorization: Bearer YOUR_CRON_SECRET`. Vercel Cron or the deployment platform can manage the schedule.

Set `SUPABASE_SERVICE_ROLE_KEY` so signups create confirmed accounts server-side and sign users in immediately without email verification. The key is used only in server actions and routes. Existing unverified accounts are also confirmed automatically when they sign in.

Run the acceptance checks against a staging workspace with test accounts.

1. Sign up with a new email, name, and password without confirming an email. The account should land on the dashboard as a student in the shared Personal Workspace. Join a team and confirm the sidebar workspace switcher lists that team. Sign in as a mentor from the footer mentor portal, invite a second account from Student Management, and confirm it gains access after registering.
2. Create a team with a lead account. Request to join with the student account, approve the request, and confirm a student on a separate team cannot load the project URL.
3. Create a project and one issue at each hierarchy level. Assign the task and move it on the board from the student account. Refresh and verify the status, activity, and Epic progress.
4. Install the configured GitHub App, link a test repository, and open a PR with the issue key in its title. Review and merge it. Verify the issue association, GitHub status, activity timeline and assignee notification. Redeliver an event and confirm it produces a single record.
5. Publish an assignment with starter code and a PDF. Verify the unread notification badge. Clone the template as a student, edit it, save and reload. Check that another recipient sees the original code and the mentor cannot see the draft. Download the PDF, edit it locally and attach the completed copy when submitting. Request a revision, check that the editor starts with the previous response, then grade the second version. Confirm both versions, download permission, feedback history, and mentor analytics.
6. Request a password reset, follow the recovery URL, and sign in with the updated password. Suspend the student and confirm private records are no longer accessible.

[Supabase Next.js SSR setup](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
