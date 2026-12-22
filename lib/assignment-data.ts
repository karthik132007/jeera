import { service, rows, type Context } from "./supabase";
import type {
  Assignment,
  Target,
  Submission,
  Evaluation,
  FileRow,
} from "./types";

type SubmissionHistory = Submission & {
  assignment_evaluations: Evaluation[];
  submission_attachments?: FileRow[];
};
type Recipient = Target & {
  assignment_drafts?: {
    response: string;
    drive_url: string | null;
    revision: string;
    updated_at: string;
  } | null;
  assignment_submissions?: SubmissionHistory[];
};
type AssignmentHistory = Assignment & {
  assignment_targets: Recipient[];
  assignment_attachments?: FileRow[];
};

export async function assignmentData(
  ctx: Context,
  id?: string,
  countsOnly = false,
) {
  // Detail pages need every version. Lists only display the latest status per recipient.
  const history = id
    ? "*,assignment_attachments(*),assignment_targets(*,assignment_drafts(response,drive_url,revision,updated_at),assignment_submissions(*,assignment_evaluations(*),submission_attachments(*)))"
    : "id,title,type,deadline,max_marks,published_at,assignment_targets(*,assignment_submissions(id,target_id,version,assignment_evaluations(id,submission_id,status,marks)))";
  const fields = countsOnly
    ? "id,title,type,deadline,max_marks,published_at,assignment_targets(id,assignment_id)"
    : history;
  const query = ctx.client
    .from("assignments")
    .select(fields)
    .eq("workspace_id", ctx.id)
    .order("deadline");
  if (id) query.eq("id", id);
  if (!countsOnly) {
    const versions = "assignment_targets.assignment_submissions";
    const reviews = versions + ".assignment_evaluations";
    query
      .order("version", { referencedTable: versions, ascending: false })
      .order("created_at", { referencedTable: reviews, ascending: false })
      .order("id", { referencedTable: reviews, ascending: false });
    if (!id)
      query
        .limit(1, { referencedTable: versions })
        .limit(1, { referencedTable: reviews });
  }
  const assignments = await rows<AssignmentHistory>(query);
  const targets = assignments.flatMap((a) => a.assignment_targets);
  const submissions = targets.flatMap((t) => t.assignment_submissions ?? []);
  const evaluations = submissions.flatMap((s) => s.assignment_evaluations);
  return {
    assignments,
    targets,
    submissions,
    evaluations,
    references: assignments.flatMap((a) => a.assignment_attachments ?? []),
    attachments: submissions.flatMap((s) => s.submission_attachments ?? []),
  };
}

// Unlinked uploads have no attachment row, so normal file access policies hide
// them. Only inspect the authenticated mentor's own workspace folder.
export async function unfinishedUploads(ctx: Context) {
  if (!ctx.mentor || !process.env.SUPABASE_SERVICE_ROLE_KEY) return [];
  const prefix = `reference/${ctx.id}/${ctx.user.id}`;
  const bucket = service().storage.from("jeera-files");
  const { data } = await bucket.list(prefix, {
    limit: 50,
    sortBy: { column: "created_at", order: "desc" },
  });
  const files =
    data?.filter((f) => f.id && /^[a-f0-9-]{36}$/.test(f.name)) ?? [];
  if (!files.length) return [];
  const linked = await rows<{ path: string }>(
    ctx.client
      .from("assignment_attachments")
      .select("path")
      .in(
        "path",
        files.map((f) => prefix + "/" + f.name),
      ),
  );
  return Promise.all(
    files
      .filter((f) => !linked.some((row) => row.path === prefix + "/" + f.name))
      .slice(0, 5)
      .map(async (f) => {
        const path = prefix + "/" + f.name;
        let title = "";
        const markdown = f.metadata?.mimetype === "text/markdown";
        if (markdown && f.metadata && f.metadata.size <= 65536) {
          const { data } = await bucket.download(path);
          title =
            (await data?.text())
              ?.match(/^#\s+([^\r\n]+)/m)?.[1]
              .trim()
              .slice(0, 180) ?? "";
        }
        const filename =
          (title.replace(/[/\\]/g, "-") || "Reference") +
          (markdown ? ".md" : "");
        const { data } = await bucket.createSignedUrl(path, 300, {
          download: filename,
        });
        return {
          id: f.name,
          title,
          filename,
          created: f.created_at,
          url: data?.signedUrl,
        };
      }),
  );
}
