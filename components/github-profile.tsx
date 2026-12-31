import {
  BookOpen,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Star,
  Users,
} from "lucide-react";
import { disconnectGitHub } from "@/lib/auth-actions";
import { displayDate, initial } from "@/lib/domain";
import type { GitHubCommit, GitHubUserProfile } from "@/lib/github";
import { Badge, Empty, Panel } from "./presentation";
import { Button } from "./ui/button";

const WEEKS = 13;
export function githubIdentityNotice(notice: string) {
  if (notice === "connected") return "GitHub identity connected.";
  if (notice === "disconnected") return "GitHub account disconnected.";
  if (notice === "disconnect-failed")
    return "Could not disconnect GitHub. Refresh your profile and try again.";
  if (notice === "denied") return "GitHub authorization was declined.";
  if (notice === "account-linked")
    return "This GitHub account is linked to another JEERA account. Choose a different GitHub account, or sign in to the original JEERA account and disconnect GitHub from its Profile.";
  return "GitHub authorization could not be completed. Try connecting again.";
}

function commitCalendar(commits: GitHubCommit[]) {
  const counts = new Map<string, number>();
  for (const commit of commits) {
    const key = commit.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() + (6 - end.getUTCDay()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (WEEKS * 7 - 1));
  const days: {
    key: string;
    count: number;
    level: number;
    future: boolean;
  }[] = [];
  for (let index = 0; index < WEEKS * 7; index++) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    const future = date > today;
    const count = future ? 0 : (counts.get(key) ?? 0);
    const level =
      count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
    days.push({ key, count, level, future });
  }
  return days;
}

export function GitHubIdentity({
  username,
  githubUserId,
  profile,
  notice,
  canConnect,
}: {
  username: string | null;
  githubUserId: number | null;
  profile: GitHubUserProfile | null;
  notice?: string;
  canConnect: boolean;
}) {
  return (
    <Panel title="GitHub identity">
      <div className="padded form-stack github-identity">
        {notice && (
          <p
            role="status"
            className={
              notice === "connected" || notice === "disconnected"
                ? "success-text"
                : "error-text"
            }
          >
            {githubIdentityNotice(notice)}
          </p>
        )}
        {username ? (
          <>
            <div className="github-profile-head">
              <span
                className="github-avatar"
                style={
                  profile?.avatar_url
                    ? {
                        backgroundImage:
                          "url(" + JSON.stringify(profile.avatar_url) + ")",
                      }
                    : undefined
                }
              >
                {!profile?.avatar_url && initial(username)}
              </span>
              <div className="github-profile-copy">
                <div className="github-name-row">
                  <strong>{profile?.name || username}</strong>
                  <Badge tone="green">Connected</Badge>
                </div>
                <a
                  href={
                    profile?.html_url ||
                    "https://github.com/" + encodeURIComponent(username)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  @{username}
                  <ExternalLink size={11} />
                </a>
                {profile?.bio && <p>{profile.bio}</p>}
              </div>
            </div>
            {profile && (
              <div className="github-stats">
                <span>
                  <BookOpen size={14} />
                  <strong>{profile.public_repos ?? 0}</strong>
                  <small>Repositories</small>
                </span>
                <span>
                  <Users size={14} />
                  <strong>{profile.followers ?? 0}</strong>
                  <small>Followers</small>
                </span>
                <span>
                  <Star size={14} />
                  <strong>{profile.following ?? 0}</strong>
                  <small>Following</small>
                </span>
              </div>
            )}
            {!profile && (
              <p className="muted">
                GitHub profile details are unavailable right now. Try again
                later or reconnect your account.
              </p>
            )}
          </>
        ) : (
          <div className="github-connect-empty">
            <span className="github-connect-icon">
              <GitBranch size={19} />
            </span>
            <div>
              <strong>Connect your GitHub account</strong>
              <p className="muted">
                Verify your GitHub identity to show your profile and commit map.
              </p>
            </div>
          </div>
        )}
        {canConnect ? (
          <form action="/api/github/start">
            <Button
              variant={username ? "outline" : "default"}
              className={username ? undefined : "button-block"}
            >
              <GitBranch size={16} />
              {username ? "Reconnect GitHub" : "Connect GitHub"}
            </Button>
          </form>
        ) : (
          <p className="muted">
            GitHub connection is unavailable until the workspace integration is
            configured.
          </p>
        )}
        {githubUserId !== null && (
          <form action={disconnectGitHub.bind(null, githubUserId)}>
            <Button variant="ghost">Disconnect GitHub</Button>
          </form>
        )}
      </div>
    </Panel>
  );
}

export function GitHubActivity({
  username,
  profile,
  commits,
  incomplete,
}: {
  username: string;
  profile: GitHubUserProfile | null;
  commits: GitHubCommit[];
  incomplete: boolean;
}) {
  const days = commitCalendar(commits);
  const count = days.reduce((total, day) => total + day.count, 0);
  const recent = commits.slice(0, 6);
  return (
    <Panel
      title="GitHub commit map"
      description={
        "Commit activity for @" +
        username +
        (profile?.name ? " · " + profile.name : "")
      }
    >
      <div className="padded github-activity-body">
        <div className="commit-map-card">
          <div className="commit-map-head">
            <span className="muted">Last {WEEKS} weeks</span>
            <strong>
              {count} {count === 1 ? "commit" : "commits"}
            </strong>
          </div>
          <div
            className="commit-map"
            role="img"
            aria-label={`${count} GitHub commits over the last ${WEEKS} weeks`}
          >
            {days.map((day) => (
              <span
                key={day.key}
                className={
                  "commit-cell level-" +
                  day.level +
                  (day.future ? " future" : "")
                }
                title={
                  day.count +
                  " commit" +
                  (day.count === 1 ? "" : "s") +
                  " on " +
                  day.key
                }
              />
            ))}
          </div>
          {incomplete && (
            <small className="github-activity-notice">
              Some GitHub results are unavailable or have reached the search
              limit.
            </small>
          )}
          <div className="commit-map-foot">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <i key={level} className={"commit-cell level-" + level} />
            ))}
            <span>More</span>
          </div>
        </div>
        <div className="github-recent-commits">
          <div className="commit-map-head">
            <span className="muted">Recent commits</span>
            <a
              href={
                profile?.html_url ||
                "https://github.com/" + encodeURIComponent(username)
              }
              target="_blank"
              rel="noreferrer"
            >
              View GitHub
              <ExternalLink size={11} />
            </a>
          </div>
          {recent.length ? (
            <ul>
              {recent.map((commit) => (
                <li key={commit.id + commit.url}>
                  <a href={commit.url} target="_blank" rel="noreferrer">
                    <GitCommitHorizontal size={14} />
                    <span>
                      <strong>{commit.title}</strong>
                      <small>
                        {commit.repo} · {displayDate(commit.date)}
                      </small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={
                incomplete
                  ? "Commit results unavailable"
                  : "No recent commits found"
              }
              detail="Activity includes commits on public default branches and pushes recorded in linked projects."
              icon={GitCommitHorizontal}
            />
          )}
        </div>
      </div>
    </Panel>
  );
}
