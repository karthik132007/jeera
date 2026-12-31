import Link from "next/link";
import { Suspense } from "react";
import { Bell } from "lucide-react";
import { rows, type Context } from "@/lib/supabase";
import { displayDate } from "@/lib/domain";
import { githubIdentityConfigured } from "@/lib/github";
import { loadGitHubProfile } from "@/lib/github-profile";
import { GitHubActivity, GitHubIdentity } from "./github-profile";
import type { Announcement, Notice, Profile } from "@/lib/types";
import { ActionForm, Dialog, Field, TextArea } from "./forms";
import { Avatar, Badge, Empty, PageHead, Panel, Table } from "./presentation";

export async function Notifications({ ctx }: { ctx: Context }) {
  const notices = await rows<Notice>(
    ctx.client
      .from("notifications")
      .select("*")
      .eq("workspace_id", ctx.id)
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(100),
  );
  return (
    <>
      <PageHead
        title="Notifications"
        description="Team, issue and assignment updates."
        actions={
          notices.some((n) => !n.read_at) && (
            <ActionForm
              operation="notification.read"
              hidden={{ id: "" }}
              compact
              label="Mark all as read"
              variant="outline"
            />
          )
        }
      />
      <Panel title="Inbox">
        {notices.length ? (
          notices.map((n) => (
            <div className="list-line" key={n.id}>
              <Link href={n.href}>
                <strong>{n.title}</strong>
                <small>{displayDate(n.created_at)}</small>
              </Link>
              {n.read_at ? (
                <Badge>Read</Badge>
              ) : (
                <ActionForm
                  operation="notification.read"
                  hidden={{ id: n.id }}
                  compact
                  label="Mark read"
                  variant="outline"
                />
              )}
            </div>
          ))
        ) : (
          <Empty
            title="You’re all caught up"
            detail="New notifications will arrive here."
            icon={Bell}
          />
        )}
      </Panel>
    </>
  );
}
export function ProfileSettings({
  ctx,
  notice,
}: {
  ctx: Context;
  notice?: string;
}) {
  const p = ctx.profile;
  return (
    <>
      <PageHead
        title="Profile settings"
        description="Manage your profile and GitHub identity."
      />
      <div className="dashboard-grid">
        <Panel title="Your profile">
          <div className="padded">
            <ActionForm operation="profile.update">
              <Field
                label="Full name"
                name="full_name"
                value={p?.full_name}
                required
              />
              <Field
                label="Username"
                name="username"
                value={p?.username}
                required
              />
              <TextArea name="bio" label="Biography" value={p?.bio} />
              <Field
                label="Skills"
                name="skills"
                value={p?.skills.join(", ")}
              />
              <Field
                label="Areas of interest"
                name="interests"
                value={p?.interests.join(", ")}
              />
            </ActionForm>
          </div>
        </Panel>
        <div className="form-stack">
          <Panel title="Profile picture">
            <div className="padded profile-picture">
              <Avatar person={p ?? undefined} />
              <ActionForm
                operation="profile.avatar"
                label="Upload profile picture"
              >
                <label>
                  Image file
                  <input
                    name="avatar"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    required
                  />
                </label>
                <small>PNG, JPEG, or WebP, up to 5 MB.</small>
              </ActionForm>
            </div>
          </Panel>
          <Panel title="Account">
            <div className="padded">
              <p>{ctx.user.email}</p>
              <p className="capital">
                {ctx.role} · Joined {displayDate(p?.created_at)}
              </p>
              <Link className="more" href="/reset">
                Reset password
              </Link>
            </div>
          </Panel>
        </div>
      </div>
      <Suspense
        fallback={
          <Panel title="GitHub">
            <p className="padded muted">Loading GitHub activity…</p>
          </Panel>
        }
      >
        <ProfileGitHub ctx={ctx} notice={notice} />
      </Suspense>
    </>
  );
}

async function ProfileGitHub({
  ctx,
  notice,
}: {
  ctx: Context;
  notice?: string;
}) {
  const profile = ctx.profile;
  const github = profile?.github_username
    ? await loadGitHubProfile(
        ctx,
        profile.github_username,
        profile.github_user_id,
      )
    : null;
  return (
    <>
      <GitHubIdentity
        username={github?.username ?? null}
        githubUserId={profile?.github_user_id ?? null}
        profile={github?.profile ?? null}
        notice={notice}
        canConnect={githubIdentityConfigured()}
      />
      {github && <GitHubActivity {...github} />}
    </>
  );
}
const now = () => Date.now();
export async function Members({ ctx }: { ctx: Context }) {
  const [members, profiles, invites] = await Promise.all([
    rows<{
      user_id: string;
      email: string;
      role: string;
      active: boolean;
      created_at: string;
    }>(
      ctx.client
        .from("workspace_members")
        .select("*")
        .eq("workspace_id", ctx.id)
        .order("created_at"),
    ),
    rows<Profile>(ctx.client.from("profiles").select("*")),
    rows<{
      id: string;
      email: string;
      expires_at: string;
      redeemed_at: string | null;
    }>(
      ctx.client
        .from("invitations")
        .select("*")
        .eq("workspace_id", ctx.id)
        .order("created_at", { ascending: false }),
    ),
  ]);
  const students = members.filter((m) => m.role === "student");
  return (
    <>
      <PageHead
        title="Student management"
        description="Invite students and manage workspace access."
        actions={
          <Dialog title="Invite a student" trigger="Invite student">
            <p className="muted">
              Share the registration URL with this member after saving their
              invitation.
            </p>
            <ActionForm operation="mentor.invite" label="Save invitation">
              <Field label="Student email" name="email" type="email" required />
            </ActionForm>
          </Dialog>
        }
      />
      <Panel title="Students">
        {students.length ? (
          <Table headers={["Student", "Role", "Joined", "Access", "Action"]}>
            {students.map((m) => (
              <tr key={m.user_id}>
                <td>
                  <Link href={"/mentor/members?member=" + m.user_id}>
                    {profiles.find((p) => p.id === m.user_id)?.full_name ||
                      m.email}
                  </Link>
                  <small>{m.email}</small>
                </td>
                <td className="capital">{m.role}</td>
                <td>{displayDate(m.created_at)}</td>
                <td>
                  <Badge tone={m.active ? "green" : "amber"}>
                    {m.active ? "Active" : "Suspended"}
                  </Badge>
                </td>
                <td>
                  {m.role === "student" && (
                    <ActionForm
                      compact
                      variant="outline"
                      operation="mentor.access"
                      hidden={{ id: m.user_id, active: m.active ? "" : "on" }}
                      label={m.active ? "Suspend" : "Restore"}
                      confirm={
                        m.active
                          ? "Suspend workspace access for this student?"
                          : undefined
                      }
                    />
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No students yet" />
        )}
      </Panel>
      <Panel title="Invitations">
        {invites.length ? (
          invites.map((i) => (
            <div className="list-line" key={i.id}>
              <span>{i.email}</span>
              <Badge>
                {i.redeemed_at
                  ? "Redeemed"
                  : new Date(i.expires_at).getTime() < now()
                    ? "Expired"
                    : "Expires " + displayDate(i.expires_at)}
              </Badge>
            </div>
          ))
        ) : (
          <Empty title="No invitations yet" />
        )}
      </Panel>
    </>
  );
}
export async function WorkspaceSettings({ ctx }: { ctx: Context }) {
  const announcements = await rows<Announcement>(
    ctx.client
      .from("announcements")
      .select("*")
      .eq("workspace_id", ctx.id)
      .order("created_at", { ascending: false }),
  );
  return (
    <>
      <PageHead
        title="Workspace settings"
        description="Manage workspace defaults and announcements."
      />
      <Panel title="Workspace defaults">
        <div className="padded">
          <ActionForm operation="mentor.settings">
            <Field
              name="name"
              label="Workspace name"
              value={ctx.settings.name}
              required
            />
            <Field
              name="max_team_size"
              label="Maximum team capacity"
              type="number"
              min={3}
              max={30}
              value={ctx.settings.max_team_size}
              required
            />
            <Field
              name="story_points"
              label="Story point scale"
              value={ctx.settings.story_points.join(", ")}
              required
            />
          </ActionForm>
        </div>
      </Panel>
      <Panel
        title="Announcements"
        action={
          <Dialog title="New announcement" trigger="Add announcement">
            <ActionForm
              operation="announcement.save"
              hidden={{ id: "" }}
              label="Publish announcement"
            >
              <Field label="Title" name="title" required />
              <TextArea label="Body" name="body" required />
            </ActionForm>
          </Dialog>
        }
      >
        {announcements.length ? (
          announcements.map((a) => (
            <div className="list-line" key={a.id}>
              <div>
                <strong>{a.title}</strong>
                <p className="preserve">{a.body}</p>
              </div>
              <div className="row-actions">
                <Dialog
                  title="Edit announcement"
                  trigger="Edit"
                  variant="outline"
                >
                  <ActionForm
                    operation="announcement.save"
                    hidden={{ id: a.id }}
                  >
                    <Field
                      label="Title"
                      name="title"
                      value={a.title}
                      required
                    />
                    <TextArea
                      label="Body"
                      name="body"
                      value={a.body}
                      required
                    />
                  </ActionForm>
                </Dialog>
                <ActionForm
                  operation="announcement.delete"
                  hidden={{ id: a.id }}
                  compact
                  variant="outline"
                  label="Delete"
                  confirm="Delete this announcement?"
                />
              </div>
            </div>
          ))
        ) : (
          <Empty title="No announcements yet" />
        )}
      </Panel>
    </>
  );
}
