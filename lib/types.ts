export const statuses = [
  "Backlog",
  "To Do",
  "In Progress",
  "In Review",
  "Blocked",
  "Done",
] as const;
export const priorities = [
  "Lowest",
  "Low",
  "Medium",
  "High",
  "Critical",
] as const;
export const issueTypes = ["epic", "story", "task", "subtask"] as const;
export const projectStatuses = [
  "Planning",
  "Active",
  "On Hold",
  "Completed",
  "Archived",
] as const;
export type IssueType = (typeof issueTypes)[number];
export type IssueStatus = (typeof statuses)[number];
export type Profile = {
  id: string;
  full_name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string;
  skills: string[];
  interests: string[];
  github_username: string | null;
  github_user_id: number | null;
  github_onboarding_complete: boolean;
  created_at: string;
};
export type Team = {
  id: string;
  name: string;
  description: string;
  tags: string[];
  skills: string[];
  capacity: number;
  avatar_url: string | null;
  published: boolean;
};
export type Member = {
  team_id: string;
  user_id: string;
  role: "lead" | "member";
};
export type RequestRow = {
  team_id: string;
  user_id: string;
  kind: "request" | "invitation";
  status: string;
};
export type Project = {
  id: string;
  team_id: string | null;
  key: string;
  name: string;
  description: string;
  lead_id: string;
  status: string;
  starts_on: string | null;
  due_on: string | null;
  tags: string[];
};
export type ProjectWithAccess = Project & { canManage?: boolean };
export type Issue = {
  id: string;
  project_id: string;
  issue_key: string;
  type: IssueType;
  parent_id: string | null;
  title: string;
  description: string;
  acceptance_criteria: string;
  status: IssueStatus;
  priority: (typeof priorities)[number];
  assignee_id: string | null;
  reporter_id: string;
  story_points: number | null;
  effort_hours: number | null;
  labels: string[];
  starts_on: string | null;
  due_on: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};
export type Activity = {
  subject_id: string | null;
  id: string;
  actor_id: string | null;
  project_id: string | null;
  detail: string;
  action: string;
  created_at: string;
  issue_id: string | null;
};
export type Notice = {
  id: string;
  title: string;
  href: string;
  read_at: string | null;
  created_at: string;
};
export type Todo = {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string;
  completed: boolean;
  created_at: string;
  updated_at: string;
};
export type WorkspaceDocument = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  uploaded_by: string;
  kind: "assignment" | "document";
  title: string;
  notes: string;
  path: string;
  filename: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
};
export type Announcement = {
  id: string;
  title: string;
  body: string;
  created_at: string;
};
export type Assignment = {
  id: string;
  title: string;
  description: string;
  instructions: string;
  template?: string;
  template_kind?: "code" | "page";
  type: "individual" | "team";
  deadline: string;
  max_marks: number;
  criteria: string;
  requirements: string;
  published_at: string | null;
};
export type Target = {
  id: string;
  assignment_id: string;
  user_id: string | null;
  team_id: string | null;
  started_at: string | null;
};
export type Submission = {
  id: string;
  target_id: string;
  version: number;
  response: string;
  repository_url: string | null;
  drive_url: string | null;
  deployment_url: string | null;
  notes: string;
  created_at: string;
  submitted_by: string;
};
export type Evaluation = {
  id: string;
  submission_id: string;
  status: string;
  marks: number | null;
  feedback: string;
  created_at: string;
};
export type FileRow = {
  id: string;
  path: string;
  filename: string;
  submission_id?: string;
};
