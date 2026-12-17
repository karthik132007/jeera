import Link from "next/link";
import { GitBranch, GitPullRequest } from "lucide-react";
import { rows, type Context } from "@/lib/supabase";
import {
  githubConfig,
  githubAppConfig,
  githubRepositoryCommits,
} from "@/lib/github";
import { displayDate } from "@/lib/domain";
import { Badge, Empty, Panel, Table } from "./presentation";
import { Button } from "./ui/button";
import { Field } from "./forms";

type Repo = {
  id: number;
  installation_id: number;
  full_name: string;
  html_url: string;
  active: boolean;
};
type Event = {
  repository_id: number;
  kind: string;
  external_id: string;
  issue_id: string | null;
  actor_login: string | null;
  title: string;
  url: string;
  state: string | null;
  occurred_at: string;
};
export async function githubData(ctx: Context, id: string) {
  const [repos, events] = await Promise.all([
    rows<Repo>(
      ctx.client
        .from("github_repositories")
        .select("id,installation_id,full_name,html_url,active")
        .eq("project_id", id),
    ),
    rows<Event>(
      ctx.client
        .from("github_activity")
        .select("*,github_repositories!inner(project_id)")
        .eq("github_repositories.project_id", id)
        .order("occurred_at", { ascending: false })
        .limit(200),
    ),
  ]);
  const active = repos.filter((repo) => repo.active);
  const config = githubAppConfig();
  const history = config
    ? await Promise.allSettled(
        active.map(async (repo) => {
          const commits = await githubRepositoryCommits(repo, config);
          return commits.map((commit): Event => ({
            repository_id: repo.id,
            kind: "commit",
            external_id: commit.id,
            issue_id: null,
            actor_login: commit.actor,
            title: commit.title,
            url: commit.url,
            state: null,
            occurred_at: commit.date,
          }));
        }),
      )
    : [];
  const merged = new Map<string, Event>();
  const key = (row: Event) =>
    [row.repository_id, row.kind, row.external_id].join(":");
  for (const result of history) {
    if (result.status === "fulfilled")
      for (const event of result.value) merged.set(key(event), event);
  }
  for (const event of events) merged.set(key(event), event);
  return {
    repos,
    events: [...merged.values()]
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      .slice(0, 200),
    historyUnavailable:
      active.length > 0 &&
      (!config || history.some((entry) => entry.status === "rejected")),
  };
}

const notices: Record<string, string> = {
  connected: "Repository linked.",
  denied: "GitHub authorization was declined.",
  "repository-access":
    "Check the repository name and authorize with a GitHub account that has repository admin access.",
  "app-access":
    "Install the JEERA GitHub App on this repository and confirm that the installation is active.",
  "already-linked": "This repository is already linked to another project.",
  failed: "GitHub connection failed. Try linking the repository again.",
};

export function GitHubProject({
  data: { repos, events, historyUnavailable },
  id,
  manage,
  notice,
}: {
  data: Awaited<ReturnType<typeof githubData>>;
  id: string;
  manage: boolean;
  notice?: string;
}) {
  const config = githubConfig();
  const appConfig = githubAppConfig();
  return (
    <>
      <Panel
        title="Connected repositories"
        description="Repositories that share commits and pull requests with this project."
      >
        <p className="padded muted">
          To connect your personal GitHub account, go to{" "}
          <Link className="more" href="/profile">
            Profile settings
          </Link>
          .
        </p>
        {notice && (
          <p
            className={
              "padded " +
              (notice === "connected" ? "success-text" : "error-text")
            }
            role="status"
          >
            {Object.hasOwn(notices, notice) ? notices[notice] : notices.failed}
          </p>
        )}
        {repos.length ? (
          repos.map((r) => (
            <div className="list-line" key={r.id}>
              <a href={r.html_url} target="_blank" rel="noreferrer">
                {r.full_name}
              </a>
              <Badge tone={r.active ? "green" : "amber"}>
                {r.active ? "Connected" : "Unavailable"}
              </Badge>
            </div>
          ))
        ) : (
          <Empty title="No repositories linked" icon={GitBranch} />
        )}
        {manage && (
          <div className="padded form-stack">
            {config ? (
              <form action="/api/github/start" className="form-stack">
                <input type="hidden" name="project" value={id} />
                <Field
                  label="Project repository"
                  name="repo"
                  placeholder="owner/repository or GitHub URL"
                  required
                />
                <Button>Link repository</Button>
              </form>
            ) : (
              <p className="muted">
                {appConfig
                  ? "GitHub OAuth credentials are missing. Add GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET to link repositories."
                  : "GitHub App installation credentials are incomplete. Add GITHUB_APP_SLUG and a valid PEM private key in GITHUB_APP_PRIVATE_KEY."}
              </p>
            )}
          </div>
        )}
      </Panel>
      <div className="dashboard-grid">
        {[
          ["Commits", events.filter((e) => e.kind === "commit").length],
          [
            "Open pull requests",
            events.filter(
              (e) => e.kind === "pull_request" && e.state === "Open",
            ).length,
          ],
          [
            "Merged pull requests",
            events.filter(
              (e) => e.kind === "pull_request" && e.state === "Merged",
            ).length,
          ],
          [
            "Contributors",
            new Set(events.map((e) => e.actor_login).filter(Boolean)).size,
          ],
          ["Issues tracked", events.filter((e) => e.kind === "issue").length],
          [
            "Commit statuses",
            events.filter((e) => e.kind === "commit_status").length,
          ],
          ["Review events", events.filter((e) => e.kind === "review").length],
          [
            "Merge queue events",
            events.filter((e) => e.kind === "merge_queue").length,
          ],
        ].map(([label, value]) => (
          <Panel title={String(label)} key={label}>
            <div className="padded">
              <strong>{value}</strong>
            </div>
          </Panel>
        ))}
      </div>
      <Panel
        title="Development activity"
        description="Recent default-branch commits and activity received from GitHub."
      >
        {historyUnavailable && (
          <p className="padded muted" role="status">
            Some repository history is unavailable. Check the GitHub App
            installation and its Contents read permission.
          </p>
        )}
        {events.length ? (
          <Table
            headers={["Activity", "Contributor", "Status", "Issue", "Date"]}
          >
            {events.map((e) => (
              <tr key={e.repository_id + e.kind + e.external_id}>
                <td>
                  <a href={e.url} target="_blank" rel="noreferrer">
                    <small>{e.kind.replaceAll("_", " ")}</small>
                    {e.title}
                  </a>
                </td>
                <td>{e.actor_login || "—"}</td>
                <td>{e.state || "—"}</td>
                <td>
                  {e.issue_id ? (
                    <Link href={"/issues/" + e.issue_id}>View issue</Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{displayDate(e.occurred_at)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No development events yet" icon={GitPullRequest} />
        )}
      </Panel>
    </>
  );
}
