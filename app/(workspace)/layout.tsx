import { Shell } from "@/components/shell";
import { redirect } from "next/navigation";
import { githubIdentityConfigured } from "@/lib/github";
import { rows, workspace, workspaceProjects } from "@/lib/supabase";

export const fetchCache = "force-no-store";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await workspace();
  if (
    ctx?.profile?.github_onboarding_complete === false &&
    githubIdentityConfigured()
  )
    redirect("/onboarding");
  const [notifications, accessibleProjects, memberships] = ctx
    ? await Promise.all([
        ctx.client
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", ctx.id)
          .eq("user_id", ctx.user.id)
          .is("read_at", null),
        workspaceProjects(ctx),
        rows<{
          team_id: string;
          role: string;
          teams: { name: string } | null;
        }>(
          ctx.client
            .from("team_members")
            .select("team_id,role,teams(name)")
            .eq("workspace_id", ctx.id)
            .eq("user_id", ctx.user.id),
        ),
      ])
    : [null, [], []];
  const teams = memberships.map((row) => ({
    id: row.team_id,
    name: row.teams?.name ?? "Team",
  }));
  const leadTeams = new Set(
    memberships.filter((row) => row.role === "lead").map((row) => row.team_id),
  );
  const projects = (
    ctx?.mentor
      ? accessibleProjects.filter(
          (project) =>
            project.team_id !== null || project.lead_id === ctx.user.id,
        )
      : accessibleProjects
  ).map((project) => ({
    ...project,
    canManage: ctx
      ? ctx.mentor ||
        (project.team_id
          ? leadTeams.has(project.team_id)
          : project.lead_id === ctx.user.id)
      : false,
  }));
  return (
    <Shell
      name={
        ctx?.profile?.full_name || ctx?.profile?.username || "Workspace member"
      }
      avatarUrl={ctx?.profile?.avatar_url}
      mentor={ctx?.mentor ?? false}
      workspaceName={ctx?.settings.name || "Personal Workspace"}
      ready={Boolean(ctx)}
      unread={notifications?.count ?? 0}
      projects={projects}
      teams={teams}
      scope={ctx ? ctx.id + ":" + ctx.user.id : "guest"}
    >
      {children}
    </Shell>
  );
}
