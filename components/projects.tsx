import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Activity as ActivityIcon,
  CalendarDays,
  Columns3,
  FolderKanban,
  GitBranch,
  Layers3,
  LayoutDashboard,
  Settings,
  SquareCheck,
  type LucideIcon,
} from "lucide-react";
import { rows, type Context } from "@/lib/supabase";
import { displayDate } from "@/lib/domain";
import {
  issueTypes,
  projectStatuses,
  statuses,
  type Activity,
  type FileRow,
  type Issue,
  type Profile,
  type Project,
} from "@/lib/types";
import { ActionForm, Dialog, Field, Files, Select, TextArea } from "./forms";
import {
  Avatar,
  Badge,
  Empty,
  Meter,
  More,
  PageHead,
  Panel,
  Table,
  Timeline,
} from "./presentation";
import { Board } from "./board";
import { IssueForm } from "./issue-form";
import { IssueHierarchy } from "./hierarchy";
import { GitHubProject, githubData } from "./github-project";
import { WorkspaceLink } from "./workspace-link";

type ProjectMember = { user_id: string };
type Sprint = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  status: string;
};
type SprintItem = { sprint_id: string; issue_id: string };
type Milestone = {
  id: string;
  title: string;
  due_on: string;
  completed: boolean;
};
type Comment = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
};

export function ProjectForm({
  team,
  project,
  profiles,
}: {
  team?: string;
  project?: Project;
  profiles: Profile[];
}) {
  const personal = !team && (!project || project.team_id === null);
  return (
    <ActionForm
      operation={project ? "project.update" : "project.create"}
      hidden={project ? { id: project.id } : { team_id: team ?? "" }}
      label={project ? "Save project" : "Create project"}
    >
      <Field label="Project name" name="name" value={project?.name} required />
      <TextArea
        label="Description"
        name="description"
        value={project?.description}
      />
      <div className="form-grid">
        <Select
          label="Project status"
          name="status"
          options={projectStatuses}
          value={project?.status}
        />
        {!personal && (
          <Select
            label="Project lead"
            name="lead_id"
            options={profiles.map((p) => ({
              value: p.id,
              label: p.full_name || p.username || p.id,
            }))}
            blank="Team lead (default)"
            value={project?.lead_id}
          />
        )}
        <Field
          label="Start date"
          name="starts_on"
          type="date"
          value={project?.starts_on}
        />
        <Field
          label="Expected completion"
          name="due_on"
          type="date"
          value={project?.due_on}
        />
      </div>
      <Field label="Tags" name="tags" value={project?.tags.join(", ")} />
    </ActionForm>
  );
}
export async function FileLinks({
  ctx,
  files,
}: {
  ctx: Context;
  files: FileRow[];
}) {
  const signed = await Promise.all(
    files.map(async (f) => ({
      f,
      result: await ctx.client.storage
        .from("jeera-files")
        .createSignedUrl(f.path, 300, { download: f.filename }),
    })),
  );
  return signed.length ? (
    <div className="file-links">
      {signed.map(({ f, result }) =>
        result.data ? (
          <a key={f.id} href={result.data.signedUrl}>
            {f.filename}
          </a>
        ) : (
          <small key={f.id}>{f.filename} · unavailable</small>
        ),
      )}
    </div>
  ) : null;
}

async function projectData(ctx: Context, pid: string, view = "issue") {
  const { client } = ctx;
  const needsIssues = [
    "overview",
    "board",
    "hierarchy",
    "sprints",
    "issue",
  ].includes(view);
  const needsPeople = [
    "overview",
    "board",
    "hierarchy",
    "settings",
    "issue",
  ].includes(view);
  const needsProfiles = needsPeople || view === "activity";
  const fields = needsPeople
    ? "*,teams!projects_workspace_id_team_id_fkey(team_members!team_members_workspace_id_team_id_fkey(user_id)),project_members!project_members_project_id_fkey(user_id)"
    : needsProfiles
      ? "*"
      : "*,lead:profiles!projects_lead_id_fkey(id,full_name,username,avatar_url)";
  const [result, access, issues, directory] = await Promise.all([
    client
      .from("projects")
      .select(fields)
      .eq("workspace_id", ctx.id)
      .eq("id", pid)
      .maybeSingle(),
    client.rpc("manages_project", { p: pid }),
    needsIssues
      ? rows<Issue>(
          client
            .from("issues")
            .select("*")
            .eq("project_id", pid)
            .order("number")
            .limit(10000),
        )
      : [],
    needsProfiles
      ? rows<Profile>(
          client
            .from("profiles")
            .select("id,full_name,username,avatar_url")
            .order("full_name"),
        )
      : [],
  ]);
  if (result.error) throw Error(result.error.message);
  if (!result.data || (view === "settings" && !access.data)) notFound();
  const { teams, project_members, lead, ...project } =
    result.data as unknown as Project & {
      teams?: { team_members: ProjectMember[] } | null;
      project_members?: ProjectMember[];
      lead?: Profile | null;
    };
  const team = teams?.team_members ?? [];
  const projectMembers = project_members ?? [];
  const profiles = lead ? [lead] : directory;
  const manage = Boolean(access.data);
  const eligible = new Set([...team, ...projectMembers].map((m) => m.user_id));
  const canUseSelf = project.team_id === null || eligible.has(ctx.user.id);
  const people = profiles.filter((p) =>
    manage
      ? eligible.has(p.id) || (canUseSelf && p.id === ctx.user.id)
      : p.id === ctx.user.id,
  );
  return {
    project,
    issues,
    profiles,
    projectMembers,
    people,
    manage,
  };
}

function IssueTable({
  issues,
  profiles,
}: {
  issues: Issue[];
  profiles: Profile[];
}) {
  return issues.length ? (
    <Table headers={["Issue", "Type", "Status", "Priority", "Assignee", "Due"]}>
      {issues.map((i) => (
        <tr key={i.id}>
          <td>
            <Link href={"/issues/" + i.id}>
              <small>{i.issue_key}</small>
              {i.title}
            </Link>
          </td>
          <td className="capital">{i.type}</td>
          <td>
            <Badge>{i.status}</Badge>
          </td>
          <td>
            <Badge>{i.priority}</Badge>
          </td>
          <td>
            <Avatar person={profiles.find((p) => p.id === i.assignee_id)} />
          </td>
          <td>{displayDate(i.due_on)}</td>
        </tr>
      ))}
    </Table>
  ) : (
    <Empty title="No matching issues" icon={SquareCheck} />
  );
}
const tabs = [
  "Overview",
  "Board",
  "Hierarchy",
  "Sprints",
  "Activity",
  "GitHub",
  "Settings",
];
const tabIcons: Record<string, LucideIcon> = {
  Overview: LayoutDashboard,
  Board: Columns3,
  Hierarchy: Layers3,
  Sprints: CalendarDays,
  Activity: ActivityIcon,
  GitHub: GitBranch,
  Settings: Settings,
};
export async function ProjectPage({
  ctx,
  id,
  tab = "overview",
  filter,
  notice,
}: {
  ctx: Context;
  id: string;
  tab?: string;
  filter?: string;
  notice?: string;
}) {
  if (tab === "backlog" || tab === "list")
    redirect("/projects/" + id + "/board");
  if (tab === "epics") redirect("/projects/" + id + "/hierarchy");
  if (!tabs.some((t) => t.toLowerCase() === tab)) notFound();

  const { client, user } = ctx;
  const [
    { project, issues, profiles, projectMembers, people, manage },
    activity,
    milestones,
    sprintData,
    github,
  ] = await Promise.all([
    projectData(ctx, id, tab),
    tab === "activity"
      ? rows<Activity>(
          client
            .from("activity_logs")
            .select("*")
            .eq("project_id", id)
            .order("created_at", { ascending: false })
            .limit(100),
        )
      : [],
    tab === "overview" ? loadMilestones(ctx, id) : [],
    tab === "sprints" ? loadSprints(ctx, id) : null,
    tab === "github" ? githubData(ctx, id) : null,
  ]);
  const create = (
    <Dialog title="Create issue" trigger="Create issue">
      <IssueForm
        project={id}
        issues={issues}
        people={people}
        scale={ctx.settings.story_points}
        manage={manage}
        open
      />
    </Dialog>
  );
  const tasks = issues.filter((i) => i.type === "task" || i.type === "subtask");
  const lead = profiles.find((profile) => profile.id === project.lead_id);
  return (
    <>
      <PageHead
        kicker={project.key + " / Project"}
        title={project.name}
        description={project.description}
        actions={
          <div className="row-actions project-head-meta">
            {lead && (
              <span className="project-lead">
                <Avatar person={lead} />
                <span>{lead.full_name || lead.username || "Project lead"}</span>
              </span>
            )}
            {project.team_id ? null : <Badge>Personal</Badge>}
            <Badge tone="rose">{project.status}</Badge>
          </div>
        }
      />
      <nav className="tabs" aria-label="Project views">
        {tabs
          .filter((t) => t !== "Settings" || manage)
          .map((t) => {
            const Icon = tabIcons[t];
            return (
              <WorkspaceLink
                key={t}
                prefetch={
                  ["Overview", "Board", "Hierarchy"].includes(t) &&
                  t.toLowerCase() !== tab
                    ? true
                    : null
                }
                href={
                  "/projects/" +
                  id +
                  (t === "Overview" ? "" : "/" + t.toLowerCase())
                }
                aria-current={t.toLowerCase() === tab ? "page" : undefined}
              >
                <Icon size={14} />
                {t}
              </WorkspaceLink>
            );
          })}
      </nav>
      {tab === "board" && (
        <Board
          issues={issues}
          profiles={profiles}
          manage={manage}
          userId={user.id}
          create={create}
        />
      )}
      {tab === "hierarchy" && (
        <>
          <PageHead
            title="Issue hierarchy"
            description="Follow epics into stories, tasks, and subtasks with live progress and status."
            actions={create}
          />
          <Panel>
            <IssueHierarchy
              issues={issues}
              profiles={profiles}
              initialType={filter}
            />
          </Panel>
        </>
      )}
      {tab === "overview" && (
        <>
          <div className="dashboard-grid">
            <Panel title="Delivery progress">
              <div className="padded">
                <Meter
                  value={
                    tasks.length
                      ? Math.round(
                          (tasks.filter((i) => i.status === "Done").length /
                            tasks.length) *
                            100,
                        )
                      : 0
                  }
                />
                <p>
                  {tasks.filter((i) => i.status === "Done").length} of{" "}
                  {tasks.length} tasks and subtasks done
                </p>
                <p className="muted">
                  Start {displayDate(project.starts_on)} · Due{" "}
                  {displayDate(project.due_on)}
                </p>
                <div className="tags">
                  {project.tags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              </div>
            </Panel>
            <Milestones milestones={milestones} id={id} manage={manage} />
          </div>
          <Panel title="Issue hierarchy" action={create}>
            <IssueHierarchy issues={issues} profiles={profiles} compact />
          </Panel>
        </>
      )}
      {sprintData && (
        <Sprints data={sprintData} id={id} manage={manage} issues={issues} />
      )}
      {tab === "activity" && (
        <Panel title="Project activity">
          <Timeline profiles={profiles} activity={activity} />
        </Panel>
      )}
      {github && (
        <GitHubProject data={github} id={id} manage={manage} notice={notice} />
      )}
      {tab === "settings" && (
        <div className="dashboard-grid">
          <Panel title="Project settings">
            <div className="padded">
              <ProjectForm project={project} profiles={people} />
            </div>
            <div className="padded project-delete">
              <ActionForm
                operation="project.delete"
                hidden={{ id }}
                label="Delete project"
                variant="outline"
                confirm={`Permanently delete ${project.name} (${project.key}) for everyone? This cannot be undone.`}
              >
                <h3>Delete project</h3>
                <p>
                  This permanently removes all issues, sprints, files and
                  project activity for everyone. Linked GitHub repositories stay
                  on GitHub.
                </p>
                <Field
                  label={`Type ${project.key} to confirm`}
                  name="confirmation"
                  required
                />
              </ActionForm>
            </div>
          </Panel>
          <Panel title="Explicit project access">
            <div className="padded">
              <ActionForm
                operation="project.member"
                hidden={{ id }}
                label="Grant access"
              >
                <Select
                  label="Workspace member"
                  name="user"
                  options={profiles
                    .filter(
                      (p) => !projectMembers.some((m) => m.user_id === p.id),
                    )
                    .map((p) => ({
                      value: p.id,
                      label: p.full_name || p.username || p.id,
                    }))}
                  required
                  blank="Choose a member"
                />
              </ActionForm>
            </div>
            {projectMembers.map((m) => (
              <div className="list-line" key={m.user_id}>
                <span>
                  {profiles.find((p) => p.id === m.user_id)?.full_name ||
                    m.user_id}
                </span>
                <ActionForm
                  operation="project.member"
                  hidden={{ id, user: m.user_id, remove: "on" }}
                  compact
                  label="Remove"
                  variant="outline"
                  confirm="Revoke this project access?"
                />
              </div>
            ))}
          </Panel>
        </div>
      )}
    </>
  );
}
function loadMilestones(ctx: Context, id: string) {
  return rows<Milestone>(
    ctx.client
      .from("project_milestones")
      .select("*")
      .eq("project_id", id)
      .order("due_on"),
  );
}

function Milestones({
  milestones,
  id,
  manage,
}: {
  milestones: Milestone[];
  id: string;
  manage: boolean;
}) {
  return (
    <Panel
      title="Milestones"
      action={
        manage && (
          <Dialog title="Add milestone" trigger="Milestone" variant="outline">
            <ActionForm
              operation="milestone.create"
              hidden={{ id }}
              label="Add milestone"
            >
              <Field name="title" label="Title" required />
              <Field name="due_on" label="Due date" type="date" required />
            </ActionForm>
          </Dialog>
        )
      }
    >
      {milestones.length ? (
        milestones.map((m) => (
          <div className="list-line" key={m.id}>
            <span>
              {m.title}
              <small>
                {displayDate(m.due_on)} · {m.completed ? "Complete" : "Open"}
              </small>
            </span>
            {manage && (
              <ActionForm
                operation="milestone.toggle"
                hidden={{ id: m.id, completed: m.completed ? "" : "on" }}
                label={m.completed ? "Reopen" : "Complete"}
                variant="outline"
                compact
              />
            )}
          </div>
        ))
      ) : (
        <Empty title="No milestones yet" icon={FolderKanban} />
      )}
    </Panel>
  );
}
function loadSprints(ctx: Context, id: string) {
  return Promise.all([
    rows<Sprint>(
      ctx.client
        .from("sprints")
        .select("*")
        .eq("project_id", id)
        .order("starts_on"),
    ),
    rows<SprintItem>(
      ctx.client.from("sprint_issues").select("*").eq("project_id", id),
    ),
  ]);
}

function Sprints({
  data: [sprints, items],
  id,
  manage,
  issues,
}: {
  data: [Sprint[], SprintItem[]];
  id: string;
  manage: boolean;
  issues: Issue[];
}) {
  return (
    <>
      <Panel
        title="Sprints"
        action={
          manage && (
            <Dialog title="Create sprint" trigger="Create sprint">
              <ActionForm
                operation="sprint.create"
                hidden={{ id }}
                label="Create sprint"
              >
                <Field label="Sprint name" name="name" required />
                <Field label="Start" name="starts_on" type="date" required />
                <Field label="End" name="ends_on" type="date" required />
              </ActionForm>
            </Dialog>
          )
        }
      >
        {!sprints.length && <Empty title="No sprints yet" />}
      </Panel>
      {sprints.map((s) => (
        <Panel
          key={s.id}
          title={s.name}
          description={
            displayDate(s.starts_on) +
            " – " +
            displayDate(s.ends_on) +
            " · " +
            s.status
          }
        >
          {manage && (
            <div className="padded form-grid">
              <ActionForm
                operation="sprint.status"
                hidden={{ id: s.id }}
                label="Update sprint"
              >
                <Select
                  name="status"
                  label="Sprint status"
                  options={["Planned", "Active", "Completed"]}
                  value={s.status}
                />
              </ActionForm>
              <ActionForm
                operation="sprint.issue"
                hidden={{ id, sprint_id: s.id }}
                label="Add issue"
              >
                <Select
                  label="Issue"
                  name="issue_id"
                  options={issues
                    .filter(
                      (i) =>
                        !items.some(
                          (v) => v.sprint_id === s.id && v.issue_id === i.id,
                        ),
                    )
                    .map((i) => ({
                      value: i.id,
                      label: i.issue_key + " · " + i.title,
                    }))}
                  required
                  blank="Select issue"
                />
              </ActionForm>
            </div>
          )}
          {issues
            .filter((i) =>
              items.some((v) => v.sprint_id === s.id && v.issue_id === i.id),
            )
            .map((i) => (
              <div className="list-line" key={i.id}>
                <Link href={"/issues/" + i.id}>
                  {i.issue_key} · {i.title}
                </Link>
                {manage && (
                  <ActionForm
                    compact
                    variant="outline"
                    label="Remove"
                    operation="sprint.issue"
                    hidden={{
                      id,
                      sprint_id: s.id,
                      issue_id: i.id,
                      remove: "on",
                    }}
                  />
                )}
              </div>
            ))}
        </Panel>
      ))}
    </>
  );
}
export async function IssuePage({ ctx, id }: { ctx: Context; id: string }) {
  const { client } = ctx;
  const item = (
    await rows<Issue>(client.from("issues").select("*").eq("id", id))
  )[0];
  if (!item) notFound();
  const [
    { project, issues, profiles, people, manage },
    comments,
    files,
    activity,
  ] = await Promise.all([
    projectData(ctx, item.project_id),
    rows<Comment>(
      client
        .from("issue_comments")
        .select("*")
        .eq("issue_id", id)
        .order("created_at"),
    ),
    rows<FileRow>(
      client.from("issue_attachments").select("*").eq("issue_id", id),
    ),
    rows<Activity>(
      client
        .from("activity_logs")
        .select("*")
        .eq("issue_id", id)
        .order("created_at", { ascending: false })
        .limit(40),
    ),
  ]);
  const chain: Issue[] = [];
  let parent = issues.find((i) => i.id === item.parent_id);
  while (parent) {
    chain.unshift(parent);
    parent = issues.find((i) => i.id === parent?.parent_id);
  }
  const create =
    item.type !== "subtask" &&
    (manage || item.type === "story" || item.type === "task");
  return (
    <>
      <nav className="issue-crumbs" aria-label="Issue hierarchy">
        <Link href={"/projects/" + project.id + "/hierarchy"}>
          {project.name}
        </Link>
        {chain.map((i) => (
          <Link href={"/issues/" + i.id} key={i.id}>
            {i.issue_key}
          </Link>
        ))}
        <strong>{item.issue_key}</strong>
      </nav>
      <PageHead
        title={item.title}
        description={item.issue_key + " · " + item.type}
        actions={
          <>
            {create && (
              <Dialog
                title="Create child issue"
                trigger={"Add " + issueTypes[issueTypes.indexOf(item.type) + 1]}
              >
                <IssueForm
                  project={project.id}
                  issues={issues}
                  people={people}
                  scale={ctx.settings.story_points}
                  manage={manage}
                  parent={item}
                />
              </Dialog>
            )}
            {manage && (
              <Dialog title="Edit issue" trigger="Edit issue" variant="outline">
                <IssueForm
                  project={project.id}
                  issues={issues}
                  people={people}
                  scale={ctx.settings.story_points}
                  manage
                  item={item}
                />
              </Dialog>
            )}
          </>
        }
      />
      <div className="dashboard-grid">
        <Panel title="Description">
          <div className="padded preserve">
            {item.description || "No description."}
            {item.acceptance_criteria && (
              <>
                <h3>Acceptance criteria</h3>
                <p>{item.acceptance_criteria}</p>
              </>
            )}
          </div>
        </Panel>
        <Panel title="Details">
          <div className="padded form-stack">
            <div className="split">
              <Badge>{item.status}</Badge>
              <Badge>{item.priority}</Badge>
              <Avatar
                person={profiles.find((p) => p.id === item.assignee_id)}
              />
            </div>
            <span>
              Due {displayDate(item.due_on)} · Reported by{" "}
              {profiles.find((p) => p.id === item.reporter_id)?.full_name ??
                "workspace member"}
            </span>
            {item.story_points !== null && (
              <span>{item.story_points} story points</span>
            )}
            {item.effort_hours !== null && (
              <span>{item.effort_hours} estimated hours</span>
            )}
            <div className="tags">
              {item.labels.map((l) => (
                <Badge key={l}>{l}</Badge>
              ))}
            </div>
            {(manage || item.assignee_id === ctx.user.id) && (
              <ActionForm
                operation="issue.move"
                hidden={{ id }}
                label="Update status"
              >
                <Select
                  label="Move to"
                  name="status"
                  options={statuses}
                  value={item.status}
                />
              </ActionForm>
            )}
          </div>
        </Panel>
      </div>
      <Panel title="Child issues">
        <IssueTable
          issues={issues.filter((i) => i.parent_id === id)}
          profiles={profiles}
        />
      </Panel>
      <Panel title="Attachments">
        <div className="padded">
          <FileLinks ctx={ctx} files={files} />
          <ActionForm
            operation="issue.file"
            hidden={{ id }}
            label="Upload files"
          >
            <Files />
          </ActionForm>
        </div>
      </Panel>
      <Panel title="Comments">
        {comments.map((c) => (
          <div className="list-line" key={c.id}>
            <div>
              <strong>
                {profiles.find((p) => p.id === c.author_id)?.full_name ??
                  "Student"}
              </strong>
              <small>{displayDate(c.created_at)}</small>
              <p className="preserve">{c.body}</p>
            </div>
          </div>
        ))}
        <div className="padded">
          <ActionForm
            operation="issue.comment"
            hidden={{ id }}
            label="Add comment"
          >
            <TextArea
              name="body"
              label="Comment"
              placeholder="Use @username to mention a teammate"
              required
            />
          </ActionForm>
        </div>
      </Panel>
      <Panel title="Issue activity">
        <Timeline profiles={profiles} activity={activity} />
      </Panel>
      <More href={"/projects/" + project.id + "/board"}>Back to board</More>
    </>
  );
}
