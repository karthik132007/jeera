"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  GitBranch,
  Layers3,
  ListTree,
  Search,
  SquareCheck,
  X,
} from "lucide-react";
import { descendantProgress, displayDate } from "@/lib/domain";
import {
  issueTypes,
  statuses,
  type Issue,
  type IssueType,
  type Profile,
} from "@/lib/types";
import { Avatar, Badge, Empty, Meter } from "./presentation";

const typeLabels: Record<IssueType, string> = {
  epic: "Epic",
  story: "Story",
  task: "Task",
  subtask: "Subtask",
};
const typePlurals: Record<IssueType, string> = {
  epic: "Epics",
  story: "Stories",
  task: "Tasks",
  subtask: "Subtasks",
};
const typeIcons = {
  epic: Layers3,
  story: GitBranch,
  task: SquareCheck,
  subtask: CornerDownRight,
};
function statusTone(status: Issue["status"]) {
  if (status === "Done") return "green";
  if (status === "Blocked") return "amber";
  if (status === "In Progress") return "blue";
  if (status === "In Review") return "violet";
  return "";
}
function priorityClass(priority: Issue["priority"]) {
  return "priority-chip priority-" + priority.toLowerCase();
}

export function IssueHierarchy({
  issues,
  profiles,
  initialType,
  compact = false,
}: {
  issues: Issue[];
  profiles: Profile[];
  initialType?: string;
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<IssueType | "">(() =>
    issueTypes.includes(initialType as IssueType)
      ? (initialType as IssueType)
      : "",
  );
  const [statusFilter, setStatusFilter] = useState<Issue["status"] | "">("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const idSet = useMemo(
    () => new Set(issues.map((issue) => issue.id)),
    [issues],
  );
  const childrenByParent = useMemo(() => {
    const map = new Map<string, Issue[]>();
    for (const issue of issues) {
      if (!issue.parent_id || !idSet.has(issue.parent_id)) continue;
      const list = map.get(issue.parent_id) ?? [];
      list.push(issue);
      map.set(issue.parent_id, list);
    }
    return map;
  }, [issues, idSet]);
  const roots = useMemo(
    () =>
      issues.filter((issue) => !issue.parent_id || !idSet.has(issue.parent_id)),
    [issues, idSet],
  );

  const filterActive = Boolean(query.trim() || typeFilter || statusFilter);
  const filtered = useMemo(() => {
    if (!filterActive) return null;
    const term = query.trim().toLowerCase();
    const matches = (issue: Issue) => {
      if (typeFilter && issue.type !== typeFilter) return false;
      if (statusFilter && issue.status !== statusFilter) return false;
      if (!term) return true;
      return (
        issue.issue_key.toLowerCase().includes(term) ||
        issue.title.toLowerCase().includes(term) ||
        (issue.labels ?? []).some((label) => label.toLowerCase().includes(term))
      );
    };
    const visible = new Set<string>();
    const matching = new Set<string>();
    const visit = (issue: Issue): boolean => {
      const match = matches(issue);
      if (match) matching.add(issue.id);
      let hasVisibleChild = false;
      for (const child of childrenByParent.get(issue.id) ?? [])
        if (visit(child)) hasVisibleChild = true;
      if (match || hasVisibleChild) {
        visible.add(issue.id);
        return true;
      }
      return false;
    };
    for (const root of roots) visit(root);
    return { visible, matching };
  }, [filterActive, query, typeFilter, statusFilter, childrenByParent, roots]);

  const counts = useMemo(() => {
    const result: Record<IssueType, number> = {
      epic: 0,
      story: 0,
      task: 0,
      subtask: 0,
    };
    for (const issue of issues) result[issue.type] += 1;
    return result;
  }, [issues]);
  const work = useMemo(
    () =>
      issues.filter(
        (issue) => issue.type === "task" || issue.type === "subtask",
      ),
    [issues],
  );
  const done = work.filter((issue) => issue.status === "Done").length;
  const overall = work.length ? Math.round((done / work.length) * 100) : 0;
  const storyPoints = issues
    .filter((issue) => issue.type === "story")
    .reduce((total, issue) => total + (issue.story_points ?? 0), 0);

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function expandAll() {
    setCollapsed(new Set());
  }
  function collapseAll() {
    setCollapsed(new Set(childrenByParent.keys()));
  }
  function render(issue: Issue) {
    const children = (childrenByParent.get(issue.id) ?? []).filter(
      (child) => !filtered || filtered.visible.has(child.id),
    );
    const hasChildren = children.length > 0;
    const open = hasChildren && (filterActive || !collapsed.has(issue.id));
    const assignee = profiles.find((p) => p.id === issue.assignee_id);
    const Icon = typeIcons[issue.type];
    const progress =
      issue.type === "epic" || issue.type === "story"
        ? descendantProgress(issue, issues)
        : null;
    return (
      <li
        key={issue.id}
        className={
          "hierarchy-node type-" +
          issue.type +
          (open ? " open" : "") +
          (filtered && !filtered.matching.has(issue.id)
            ? " hierarchy-context"
            : "")
        }
      >
        <div className="hierarchy-row">
          {hasChildren && !filterActive ? (
            <button
              type="button"
              className={"hierarchy-toggle" + (open ? " open" : "")}
              aria-label={
                (open ? "Collapse " : "Expand ") + issue.issue_key + " children"
              }
              aria-expanded={open}
              onClick={() => toggle(issue.id)}
            >
              <ChevronRight size={15} />
            </button>
          ) : (
            <span className="hierarchy-toggle spacer" aria-hidden="true">
              {hasChildren && <ChevronDown size={15} />}
            </span>
          )}
          <span className={"type-icon " + issue.type} aria-hidden="true">
            <Icon size={16} />
          </span>
          <div className="hierarchy-title">
            <Link href={"/issues/" + issue.id}>
              <small className="hierarchy-key">{issue.issue_key}</small>
              <span>{issue.title}</span>
            </Link>
            <div className="hierarchy-sub">
              <Badge tone={issue.type === "epic" ? "rose" : "violet"}>
                {typeLabels[issue.type]}
              </Badge>
              {issue.labels?.slice(0, 3).map((label) => (
                <Badge key={label}>{label}</Badge>
              ))}
              {issue.labels && issue.labels.length > 3 && (
                <small>+{issue.labels.length - 3}</small>
              )}
            </div>
          </div>
          <div className="hierarchy-meta">
            {progress !== null && (
              <span
                className="hierarchy-progress"
                title={progress + "% complete"}
              >
                <Meter value={progress} />
                <small>{progress}%</small>
              </span>
            )}
            {issue.story_points !== null && (
              <Badge tone="violet">{issue.story_points} pts</Badge>
            )}
            {hasChildren && (
              <small className="hierarchy-child-count">
                <ListTree size={12} aria-hidden="true" />
                {children.length} {children.length === 1 ? "child" : "children"}
              </small>
            )}
            <Badge tone={statusTone(issue.status)}>{issue.status}</Badge>
            <span className={priorityClass(issue.priority)}>
              {issue.priority}
            </span>
            {issue.due_on && (
              <span className="hierarchy-due">
                <CalendarDays size={12} />
                {displayDate(issue.due_on)}
              </span>
            )}
            {assignee ? (
              <Avatar person={assignee} />
            ) : (
              <span
                className="avatar hierarchy-unassigned"
                title="Unassigned"
                aria-label="Unassigned"
              >
                –
              </span>
            )}
          </div>
        </div>
        {open && <ul className="hierarchy-children">{children.map(render)}</ul>}
      </li>
    );
  }

  if (!issues.length) return <Empty title="No issues yet" icon={ListTree} />;

  const visibleCount = filtered ? filtered.matching.size : issues.length;
  return (
    <div className="hierarchy">
      {!compact && (
        <div className="hierarchy-summary">
          {issueTypes.map((type) => {
            const Icon = typeIcons[type];
            return (
              <div className={"hierarchy-stat type-" + type} key={type}>
                <span className={"type-icon " + type} aria-hidden="true">
                  <Icon size={15} />
                </span>
                <div>
                  <strong>{counts[type]}</strong>
                  <small>{typePlurals[type]}</small>
                </div>
              </div>
            );
          })}
          <div className="hierarchy-overall">
            <div className="hierarchy-overall-head">
              <span>
                <CheckCircle2 size={14} />
                Overall progress
              </span>
              <strong>{overall}%</strong>
            </div>
            <Meter value={overall} />
            <small>
              {done} of {work.length} tasks &amp; subtasks done
              {storyPoints ? " · " + storyPoints + " story points" : ""}
            </small>
          </div>
        </div>
      )}
      <div className="hierarchy-toolbar">
        <label className="search-control hierarchy-search">
          <Search size={15} />
          <span className="sr-only">Search hierarchy</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search issues, keys, or labels…"
          />
          {query && (
            <button
              type="button"
              className="hierarchy-clear"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X size={13} />
            </button>
          )}
        </label>
        <select
          aria-label="Filter by issue type"
          className="hierarchy-select"
          value={typeFilter}
          onChange={(event) =>
            setTypeFilter(event.target.value as IssueType | "")
          }
        >
          <option value="">All issue types</option>
          {issueTypes.map((type) => (
            <option value={type} key={type}>
              {typePlurals[type]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          className="hierarchy-select"
          value={statusFilter}
          onChange={(event) =>
            setStatusFilter(event.target.value as Issue["status"] | "")
          }
        >
          <option value="">All statuses</option>
          {statuses.map((status) => (
            <option value={status} key={status}>
              {status}
            </option>
          ))}
        </select>
        {filterActive ? (
          <small className="hierarchy-count" role="status">
            {visibleCount} of {issues.length} issues match
          </small>
        ) : (
          <div className="push-right hierarchy-toolbar-actions">
            <button
              type="button"
              className="button outline hierarchy-action"
              onClick={expandAll}
              disabled={!collapsed.size}
            >
              <ChevronDown size={14} />
              Expand all
            </button>
            <button
              type="button"
              className="button outline hierarchy-action"
              onClick={collapseAll}
              disabled={collapsed.size === childrenByParent.size}
            >
              <ChevronRight size={14} />
              Collapse all
            </button>
          </div>
        )}
      </div>
      {roots.length && visibleCount ? (
        <ul className="hierarchy-tree" aria-label="Issue hierarchy">
          {roots
            .filter((root) => !filtered || filtered.visible.has(root.id))
            .map(render)}
        </ul>
      ) : (
        <Empty
          title="No issues match these filters"
          detail="Adjust the search or filters to see more of the hierarchy."
          icon={Search}
        />
      )}
    </div>
  );
}
