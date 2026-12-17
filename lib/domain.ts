import type {
  Issue,
  Assignment,
  Target,
  Submission,
  Evaluation,
} from "./types";
export function descendantProgress(root: Issue, issues: Issue[]) {
  const children = new Map<string, Issue[]>();
  for (const issue of issues)
    if (issue.parent_id)
      children.set(issue.parent_id, [
        ...(children.get(issue.parent_id) ?? []),
        issue,
      ]);
  function leaves(issue: Issue): Issue[] {
    const next = children.get(issue.id);
    return next?.length
      ? next.flatMap(leaves)
      : issue.type === "task" || issue.type === "subtask"
        ? [issue]
        : [];
  }
  const work = leaves(root);
  return work.length
    ? Math.round(
        (work.filter((i) => i.status === "Done").length / work.length) * 100,
      )
    : 0;
}
export function assignmentStatus(
  a: Assignment,
  t?: Target,
  s?: Submission,
  e?: Evaluation,
  now = Date.now(),
) {
  if (!a.published_at) return "Draft";
  if (e) return e.status;
  if (s) return "Submitted";
  if (new Date(a.deadline).getTime() < now) return "Overdue";
  return t?.started_at ? "In Progress" : "Published";
}
export function projectKey(name: string) {
  const cleaned = name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (!cleaned) return "PRJ";
  const prefixed = /^[A-Z]/.test(cleaned) ? cleaned : "P" + cleaned;
  return prefixed.slice(0, 3).padEnd(2, "X");
}
export function projectTone(key: string) {
  let sum = 0;
  for (const character of key) sum = (sum + character.charCodeAt(0)) % 6;
  return sum;
}
export function initial(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "S"
  );
}

export function avatarStyle(url: string | null | undefined) {
  return url &&
    /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/.test(url)
    ? { backgroundImage: "url(" + JSON.stringify(url) + ")" }
    : undefined;
}
export function displayDate(date: string | null | undefined) {
  return date
    ? new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(new Date(date))
    : "—";
}
