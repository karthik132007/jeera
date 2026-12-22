import { assignmentData, unfinishedUploads } from "@/lib/assignment-data";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { rows, type Context } from "@/lib/supabase";
import { assignmentStatus, displayDate } from "@/lib/domain";
import type {
  Assignment,
  Member,
  Profile,
  Submission,
  Target,
  Team,
} from "@/lib/types";
import { SubmissionRow } from "./assignment-review";
import { ActionForm, Dialog } from "./forms";
import { Badge, Empty, PageHead, Panel, Table } from "./presentation";
import { AssignmentEditor, AssignmentForm } from "./assignment-form";
import { FileLinks } from "./projects";

export async function Assignments({
  ctx,
  id,
  management,
  filter,
}: {
  ctx: Context;
  id?: string;
  management?: boolean;
  filter?: string;
}) {
  const { client } = ctx;
  const [history, profiles, teams, studentRows, uploads] = await Promise.all([
    assignmentData(ctx, id, ctx.mentor && !id),
    ctx.mentor
      ? rows<Profile>(
          client
            .from("profiles")
            .select("id,full_name,username,avatar_url")
            .order("full_name"),
        )
      : [],
    ctx.mentor
      ? rows<Team>(
          client
            .from("teams")
            .select("*")
            .eq("workspace_id", ctx.id)
            .order("name"),
        )
      : [],
    ctx.mentor && !id
      ? rows<{ user_id: string }>(
          client
            .from("workspace_members")
            .select("user_id")
            .eq("workspace_id", ctx.id)
            .eq("role", "student")
            .eq("active", true),
        )
      : [],
    ctx.mentor && !id ? unfinishedUploads(ctx) : [],
  ]);
  const {
    assignments,
    targets,
    submissions: subs,
    evaluations: reviews,
    references,
    attachments,
  } = history;
  if (id && !assignments.length) notFound();
  const status = (a: Assignment, t?: Target) => {
    const sub = subs.find((s) => s.target_id === t?.id);
    return assignmentStatus(
      a,
      t,
      sub,
      reviews.find((e) => e.submission_id === sub?.id),
    );
  };
  if (!id) {
    const recipients = {
      students: profiles
        .filter((p) => studentRows.some((s) => s.user_id === p.id))
        .map((p) => ({
          value: p.id,
          label: p.full_name || p.username || p.id,
        })),
      teams: teams.map((t) => ({ value: t.id, label: t.name })),
    };
    const list = assignments.filter(
      (a) =>
        !filter ||
        status(
          a,
          ctx.mentor
            ? undefined
            : targets.find((t) => t.assignment_id === a.id),
        ) === filter,
    );
    return (
      <>
        <PageHead
          title={management ? "Assignment management" : "Assignments"}
          description={
            ctx.mentor
              ? "Publish engineering assignments and review submissions."
              : "Review instructions, submit work, and track mentor feedback."
          }
          actions={
            ctx.mentor && (
              <Dialog title="Create assignment" trigger="Create assignment">
                <AssignmentForm {...recipients} />
              </Dialog>
            )
          }
        />
        {uploads.map((file) => (
          <Panel
            key={file.id}
            title={file.title || "Unfinished assignment"}
            description="Only the uploaded file was saved. Complete the details and select recipients to create the assignment."
            action={
              <Dialog title="Finish assignment" trigger="Finish assignment">
                <AssignmentForm {...recipients} recovered={file} />
              </Dialog>
            }
          >
            <div className="padded file-links">
              <Badge>Not published</Badge>
              {file.url ? (
                <a href={file.url}>{file.filename}</a>
              ) : (
                file.filename
              )}{" "}
              · {displayDate(file.created)}
            </div>
          </Panel>
        ))}
        {!ctx.mentor && (
          <nav className="tabs" aria-label="Assignment status">
            {[
              "All",
              "Published",
              "In Progress",
              "Submitted",
              "Under Review",
              "Revision Requested",
              "Evaluated",
              "Overdue",
            ].map((s) => (
              <Link
                key={s}
                href={
                  s === "All"
                    ? "/assignments"
                    : "/assignments?status=" + encodeURIComponent(s)
                }
                aria-current={(filter ?? "All") === s ? "page" : undefined}
              >
                {s === "Published" ? "New" : s}
              </Link>
            ))}
          </nav>
        )}
        <Panel title={filter || "All assignments"}>
          {list.length ? (
            <Table
              headers={[
                "Assignment",
                "Type",
                "Deadline",
                ctx.mentor ? "Recipients" : "Status",
                "Max marks",
              ]}
            >
              {list.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={"/assignments/" + a.id}>
                      <small>{ctx.mentor ? status(a) : "Assignment"}</small>
                      {a.title}
                    </Link>
                  </td>
                  <td className="capital">{a.type}</td>
                  <td>{displayDate(a.deadline)}</td>
                  <td>
                    {ctx.mentor ? (
                      targets.filter((t) => t.assignment_id === a.id).length
                    ) : (
                      <Badge>
                        {status(
                          a,
                          targets.find((t) => t.assignment_id === a.id),
                        )}
                      </Badge>
                    )}
                  </td>
                  <td>{a.max_marks}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="No assignments here yet" icon={ClipboardList} />
          )}
        </Panel>
      </>
    );
  }
  const a = assignments[0];
  const teamMembers =
    ctx.mentor && a.type === "team"
      ? await rows<Member>(
          client
            .from("team_members")
            .select("team_id,user_id,role")
            .eq("workspace_id", ctx.id),
        )
      : [];
  const names = new Map(profiles.map((p) => [p.id, p.full_name || p.username]));
  const studentName = (userId: string) =>
    names.get(userId) || "Student " + userId.slice(0, 8);
  const roster = ctx.mentor
    ? targets
        .map((target) => {
          const versions = target.assignment_submissions ?? [];
          const name = target.user_id
            ? studentName(target.user_id)
            : teams.find((team) => team.id === target.team_id)?.name || "Team";
          const members = target.team_id
            ? teamMembers
                .filter((m) => m.team_id === target.team_id)
                .map((m) => studentName(m.user_id))
                .sort()
            : [];
          return { target, name, members, versions, latest: versions[0] };
        })
        .sort(
          (left, right) =>
            Number(!!right.latest) - Number(!!left.latest) ||
            left.name.localeCompare(right.name),
        )
    : [];
  const submitted = roster.filter((row) => row.latest).length;
  const renderHistory = (versions: Submission[]) =>
    versions.map((s) => (
      <details className="history" key={s.id} open={s.id === versions[0].id}>
        <summary>
          Version {s.version} ·{" "}
          {new Date(s.created_at).toLocaleString("en", {
            timeZone: "UTC",
          })}{" "}
          UTC
        </summary>
        <div className="padded preserve">
          {s.response &&
            (a.template_kind === "code" ? (
              <pre className="assignment-code">{s.response}</pre>
            ) : (
              <p>{s.response}</p>
            ))}
          {s.notes && <p>{s.notes}</p>}
          <div className="file-links">
            {s.drive_url && (
              <a href={s.drive_url} target="_blank" rel="noreferrer">
                Open in Google Drive ↗
              </a>
            )}
            {s.repository_url && (
              <a href={s.repository_url} target="_blank" rel="noreferrer">
                GitHub repository
              </a>
            )}
            {s.deployment_url && (
              <a href={s.deployment_url} target="_blank" rel="noreferrer">
                Deployment
              </a>
            )}
          </div>
          <FileLinks
            ctx={ctx}
            files={attachments.filter((f) => f.submission_id === s.id)}
          />
          {reviews
            .filter((e) => e.submission_id === s.id)
            .map((e) => (
              <div className="review-note" key={e.id}>
                <Badge>{e.status}</Badge>{" "}
                {e.marks !== null && (
                  <strong>
                    {e.marks} / {a.max_marks}
                  </strong>
                )}
                <p>{e.feedback}</p>
                <small>{displayDate(e.created_at)}</small>
              </div>
            ))}
        </div>
      </details>
    ));

  return (
    <>
      <PageHead
        kicker="Assignments"
        title={a.title}
        description={a.description}
        actions={
          <>
            <Badge tone="rose">
              {a.type === "team" ? "Team-based" : "Individual"} · {a.max_marks}{" "}
              marks
            </Badge>
            {ctx.mentor && !a.published_at && (
              <ActionForm
                operation="assignment.publish"
                hidden={{ id }}
                compact
                label="Publish assignment"
                confirm="Publish this assignment and notify its recipients?"
              />
            )}
          </>
        }
      />
      <div className="dashboard-grid">
        <Panel title="Instructions">
          <div className="padded preserve">
            <p>{a.instructions}</p>
            {a.requirements && (
              <>
                <h3>Submission requirements</h3>
                <p>{a.requirements}</p>
              </>
            )}
            {a.criteria && (
              <>
                <h3>Evaluation criteria</h3>
                <p>{a.criteria}</p>
              </>
            )}
            {references.length > 0 && (
              <>
                <h3>Starter & reference files</h3>
                {!ctx.mentor && (
                  <p>
                    Download a copy, edit it on your device and attach it when
                    submitting.
                  </p>
                )}
                <FileLinks ctx={ctx} files={references} />
              </>
            )}
          </div>
        </Panel>
        <Panel title="Assignment details">
          <div className="padded">
            <p>
              Due{" "}
              {new Date(a.deadline).toLocaleString("en", { timeZone: "UTC" })}{" "}
              UTC
            </p>
            <p>
              {ctx.mentor
                ? targets.length + " recipient groups"
                : status(a, targets[0])}
            </p>
          </div>
        </Panel>
      </div>
      {a.template && (
        <Panel
          title={a.template_kind === "code" ? "Starter code" : "Starter page"}
        >
          <div className="padded preserve">
            {a.template_kind === "code" ? (
              <pre className="assignment-code">{a.template}</pre>
            ) : (
              a.template
            )}
          </div>
        </Panel>
      )}
      {ctx.mentor ? (
        <Panel
          title="Submissions"
          className="submission-roster"
          description={
            submitted +
            " submitted · " +
            (roster.length - submitted) +
            " not submitted" +
            (a.type === "team" ? " · One grade per team" : "")
          }
        >
          {roster.length ? (
            <Table
              headers={[
                a.type === "team" ? "Team / students" : "Student",
                "Status",
                "Drive link",
                "Marks / " + a.max_marks,
                "Feedback",
                "Review",
              ]}
            >
              {roster.map(({ target, name, versions, latest, members }) => (
                <SubmissionRow
                  key={latest?.id ?? target.id}
                  name={name}
                  members={members}
                  latest={
                    latest && {
                      id: latest.id,
                      drive_url: latest.drive_url,
                      version: latest.version,
                    }
                  }
                  review={latest?.assignment_evaluations[0]}
                  maximum={a.max_marks}
                  status={status(a, target)}
                >
                  {renderHistory(versions)}
                </SubmissionRow>
              ))}
            </Table>
          ) : (
            <Empty title="No recipients assigned" icon={ClipboardList} />
          )}
        </Panel>
      ) : (
        targets.map((t) => {
          const versions = t.assignment_submissions ?? [];
          const latest = versions[0];
          const current = status(a, t);
          return (
            <Panel
              key={t.id}
              title="Your submission"
              action={<Badge tone="rose">{current}</Badge>}
            >
              {renderHistory(versions)}
              {(!latest || current === "Revision Requested") &&
                (t.assignment_drafts ? (
                  <AssignmentEditor
                    id={t.id}
                    draft={t.assignment_drafts}
                    latest={latest}
                    code={a.template_kind === "code"}
                    team={a.type === "team"}
                  />
                ) : (
                  <div className="padded">
                    <p>
                      {a.type === "team"
                        ? "Your team shares one draft."
                        : "Only you can see your draft."}{" "}
                      {a.template && !latest
                        ? "Edits leave the original template unchanged."
                        : ""}
                    </p>
                    <ActionForm
                      compact
                      operation="assignment.draft"
                      hidden={{ id: t.id }}
                      label={
                        latest
                          ? "Start revision"
                          : a.template
                            ? "Clone template"
                            : "Start work"
                      }
                    />
                  </div>
                ))}
            </Panel>
          );
        })
      )}
    </>
  );
}
