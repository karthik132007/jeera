import { rows, type Context } from "./supabase";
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
    ? "*,assignment_attachments(*),assignment_targets(*,assignment_drafts(response,revision,updated_at),assignment_submissions(*,assignment_evaluations(*),submission_attachments(*)))"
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
