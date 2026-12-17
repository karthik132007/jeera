import {
  githubPublicCommits,
  githubUserProfile,
  type GitHubCommit,
} from "./github";
import type { Context } from "./supabase";

export async function loadGitHubProfile(
  ctx: Context,
  username: string,
  userId: number | null,
) {
  const profile = await githubUserProfile(username, userId);
  const login = profile?.login ?? username;
  // Keep linked activity behind the viewer's project RLS, including private repos.
  const linked = ctx.client
    .from("github_activity")
    .select(
      "external_id,title,url,occurred_at,repository:github_repositories!inner(full_name)",
    )
    .eq("kind", "commit")
    .ilike("actor_login", login.replaceAll("_", "\\_"))
    .order("occurred_at", { ascending: false })
    .limit(300);
  const [publicActivity, activity] = await Promise.all([
    githubPublicCommits(login, userId),
    linked,
  ]);
  const commits = new Map<string, GitHubCommit>();
  for (const row of activity.data ?? []) {
    const repository = row.repository as unknown as { full_name: string };
    commits.set(row.external_id, {
      id: row.external_id,
      title: row.title,
      url: row.url,
      date: new Date(row.occurred_at).toISOString(),
      repo: repository.full_name,
    });
  }
  // Prefer the canonical author date and browser URL for public commits.
  for (const commit of publicActivity.commits) commits.set(commit.id, commit);
  return {
    profile,
    username: login,
    commits: [...commits.values()].sort((a, b) => b.date.localeCompare(a.date)),
    incomplete: publicActivity.incomplete || Boolean(activity.error),
  };
}
