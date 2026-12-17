"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  LayoutDashboard,
  Compass,
  Users,
  FolderKanban,
  FolderOpen,
  SquareCheck,
  ClipboardList,
  Bell,
  ChartNoAxesCombined,
  UsersRound,
  Settings,
  ChevronsUpDown,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  Search,
  Command,
  Menu,
  X,
  LogOut,
  type LucideIcon,
} from "lucide-react";
import { Brand } from "./brand";
import { WorkspaceLink } from "./workspace-link";
import { SidebarProjects } from "./sidebar-projects";
import { parseBoolean, usePersistentState } from "./use-persistent-state";
import { avatarStyle, initial } from "@/lib/domain";
import { signOut } from "@/lib/auth-actions";
import { workspaceColorFor, type WorkspaceColor } from "@/lib/workspace-color";
import type { ProjectWithAccess } from "@/lib/types";

type NavItem = readonly [label: string, href: string, Icon: LucideIcon];
function workspaceStyle(color: WorkspaceColor): CSSProperties {
  return {
    "--ws": color.accent,
    "--ws-ink": color.ink,
    "--ws-soft": color.soft,
  } as CSSProperties;
}
const workspaceNav: NavItem[] = [
  ["Todo", "/todos", SquareCheck],
  ["Dashboard", "/dashboard", LayoutDashboard],
  ["Discover Teams", "/teams", Compass],
  ["My Team", "/my-team", Users],
  ["My Tasks", "/my-tasks", SquareCheck],
  ["Assignments", "/assignments", ClipboardList],
  ["Documents", "/documents", FolderOpen],
];
const projectsEntry: NavItem = ["Projects", "/projects", FolderKanban];
const management: NavItem[] = [
  ["Overview", "/mentor", ChartNoAxesCombined],
  ["Team Management", "/mentor/teams", UsersRound],
  ["Assignment Management", "/mentor/assignments", ClipboardList],
  ["Analytics", "/mentor/analytics", ChartNoAxesCombined],
  ["Student Management", "/mentor/members", Users],
  ["Workspace Settings", "/mentor/settings", Settings],
];

export function Shell({
  children,
  name,
  avatarUrl,
  workspaceName,
  mentor,
  unread,
  projects,
  teams,
  ready,
  scope,
}: {
  children: ReactNode;
  name: string;
  avatarUrl?: string | null;
  workspaceName: string;
  mentor: boolean;
  unread: number;
  projects: ProjectWithAccess[];
  teams: { id: string; name: string }[];
  ready: boolean;
  scope: string;
}) {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [workspaceMenu, setWorkspaceMenu] = useState(false);
  const avatar = avatarStyle(avatarUrl);
  const sidebarKey = "jeera:sidebar:" + scope + ":";
  const [workspaceOpen, setWorkspaceOpen] = usePersistentState(
    sidebarKey + "workspace-open",
    true,
    parseBoolean,
  );
  const [managementOpen, setManagementOpen] = usePersistentState(
    sidebarKey + "management-open",
    true,
    parseBoolean,
  );
  const activeTeam = teams.find(
    (team) =>
      path === "/teams/" + team.id ||
      path.startsWith("/teams/" + team.id + "/"),
  );
  const pathTeamId = path.startsWith("/teams/")
    ? path.split("/")[2]
    : undefined;
  const workspaceKey = scope.split(":")[0] || workspaceName;
  const personalColor = workspaceColorFor(workspaceKey);
  const activeColor = workspaceColorFor(
    activeTeam?.id ?? pathTeamId ?? workspaceKey,
  );
  const activeProject = projects.find(
    (project) =>
      path === "/projects/" + project.id ||
      path.startsWith("/projects/" + project.id + "/"),
  );
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const primaryNav = mentor
    ? workspaceNav.filter(
        ([, href]) => href === "/todos" || href === "/documents",
      )
    : workspaceNav;
  const entries = [...primaryNav, projectsEntry, ...(mentor ? management : [])];
  const exact = entries.find(([, href]) => path === href);
  const section =
    exact ??
    entries
      .filter(([, href]) => path.startsWith(href + "/"))
      .sort((a, b) => b[1].length - a[1].length)[0];
  const current =
    activeProject?.name ??
    section?.[0] ??
    (path.startsWith("/issues")
      ? "Issue details"
      : path.startsWith("/notifications")
        ? "Notifications"
        : "Profile");
  function links(items: NavItem[]) {
    return items.map(([label, href, Icon]) => (
      <WorkspaceLink
        key={href}
        prefetch={href === "/my-tasks" && path !== href ? true : null}
        href={href}
        title={label}
        onClick={() => setMenu(false)}
        className={section?.[1] === href ? "side-link active" : "side-link"}
        aria-current={path === href ? "page" : undefined}
      >
        <Icon size={17} />
        <span>{label}</span>
      </WorkspaceLink>
    ));
  }
  return (
    <div
      className={narrow ? "shell narrow" : "shell"}
      style={workspaceStyle(activeColor)}
    >
      {menu && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="app-frame">
        <aside className={menu ? "sidebar shown" : "sidebar"}>
          <Link href="/dashboard" className="brand-link">
            <Brand />
          </Link>
          <div className="workspace-menu">
            {workspaceMenu && (
              <button
                type="button"
                className="menu-scrim"
                aria-label="Close workspace switcher"
                onClick={() => setWorkspaceMenu(false)}
              />
            )}
            {teams.length ? (
              <button
                type="button"
                className="workspace-switch"
                title="Switch workspace"
                aria-haspopup="menu"
                aria-expanded={workspaceMenu}
                onClick={() => setWorkspaceMenu((value) => !value)}
              >
                <span className="workspace-symbol">
                  {(activeTeam?.name ?? workspaceName)
                    .slice(0, 1)
                    .toUpperCase()}
                </span>
                <span>
                  <strong>{activeTeam?.name ?? workspaceName}</strong>
                  <small>
                    {activeTeam ? "Team workspace" : "Personal workspace"}
                  </small>
                </span>
                <ChevronsUpDown size={14} />
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="workspace-switch"
                title={workspaceName}
              >
                <span className="workspace-symbol">
                  {workspaceName.slice(0, 1).toUpperCase()}
                </span>
                <span>
                  <strong>{workspaceName}</strong>
                  <small>Personal workspace</small>
                </span>
              </Link>
            )}
            {workspaceMenu && teams.length > 0 && (
              <div
                className="workspace-dropdown"
                role="menu"
                aria-label="Workspaces"
              >
                <Link
                  href="/dashboard"
                  role="menuitem"
                  className={activeTeam ? "" : "active"}
                  style={workspaceStyle(personalColor)}
                  onClick={() => setWorkspaceMenu(false)}
                >
                  <span className="workspace-symbol">
                    {workspaceName.slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{workspaceName}</strong>
                    <small>Personal workspace</small>
                  </span>
                </Link>
                {teams.map((team) => (
                  <Link
                    key={team.id}
                    href={"/teams/" + team.id}
                    role="menuitem"
                    className={activeTeam?.id === team.id ? "active" : ""}
                    style={workspaceStyle(workspaceColorFor(team.id))}
                    onClick={() => setWorkspaceMenu(false)}
                  >
                    <span className="workspace-symbol">
                      {team.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span>
                      <strong>{team.name}</strong>
                      <small>Team workspace</small>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <nav aria-label="Workspace navigation">
            {primaryNav.length > 0 && (
              <section className="nav-section">
                <div className="nav-heading-row">
                  <button
                    type="button"
                    className="nav-heading"
                    aria-expanded={workspaceOpen}
                    onClick={() => setWorkspaceOpen((open) => !open)}
                  >
                    <ChevronDown
                      size={13}
                      className={workspaceOpen ? undefined : "rotated"}
                    />
                    <span className="nav-heading-label">Workspace</span>
                  </button>
                </div>
                {workspaceOpen && (
                  <div className="nav-links">{links(primaryNav)}</div>
                )}
              </section>
            )}
            <SidebarProjects
              projects={projects}
              scope={scope}
              onNavigate={() => setMenu(false)}
            />
            {mentor && (
              <section className="nav-section">
                <div className="nav-heading-row">
                  <button
                    type="button"
                    className="nav-heading"
                    aria-expanded={managementOpen}
                    onClick={() => setManagementOpen((open) => !open)}
                  >
                    <ChevronDown
                      size={13}
                      className={managementOpen ? undefined : "rotated"}
                    />
                    <span className="nav-heading-label">Management</span>
                  </button>
                </div>
                {managementOpen && (
                  <div className="nav-links">{links(management)}</div>
                )}
              </section>
            )}
          </nav>
          <div className="side-footer">
            <Link
              href="/profile"
              className="user-link"
              title="Profile settings"
            >
              <span className="avatar" style={avatar}>
                {!avatar && initial(name)}
              </span>
              <span>
                <strong>{name}</strong>
                <small>{mentor ? "Mentor" : "Student"}</small>
              </span>
            </Link>
            {ready && (
              <form action={signOut}>
                <button
                  className="icon-button"
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut size={17} />
                </button>
              </form>
            )}
          </div>
        </aside>
        <div className="main-wrap">
          <header className="topbar">
            <div className="breadcrumbs">
              <button
                className="icon-button desktop-toggle"
                aria-label={narrow ? "Expand sidebar" : "Collapse sidebar"}
                onClick={() => setNarrow((v) => !v)}
              >
                {narrow ? (
                  <PanelLeftOpen size={18} />
                ) : (
                  <PanelLeftClose size={18} />
                )}
              </button>
              <button
                className="icon-button mobile-toggle"
                aria-label="Open navigation"
                onClick={() => setMenu(true)}
              >
                <Menu size={20} />
              </button>
              <span className="bread-workspace">
                {activeTeam?.name ?? workspaceName}
              </span>
              <ChevronRight size={13} />
              <strong>{current}</strong>
            </div>
            <div className="top-actions">
              <button
                className="search-trigger"
                onClick={() => setSearch(true)}
              >
                <Search size={16} />
                <span>Search workspace</span>
                <kbd>
                  <Command size={12} /> K
                </kbd>
              </button>
              <Link
                href="/notifications"
                className="icon-button header-bell"
                aria-label={
                  unread ? unread + " unread notifications" : "Notifications"
                }
              >
                <Bell size={19} />
                {unread > 0 && <i />}
              </Link>
              <Link
                className="avatar header-avatar"
                href="/profile"
                aria-label="Profile settings"
                style={avatar}
              >
                {!avatar && initial(name)}
              </Link>
            </div>
          </header>
          <main className="content">{children}</main>
        </div>
        {search && (
          <dialog
            ref={(node) => {
              if (node && !node.open) node.showModal();
            }}
            className="dialog search-dialog"
            aria-label="Search workspace"
            onClose={() => {
              setSearch(false);
              setQuery("");
            }}
          >
            <div className="search-field">
              <Search size={19} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a page or project…"
                aria-label="Find a page or project"
              />
              <button
                className="icon-button"
                aria-label="Close search"
                onClick={() => setSearch(false)}
              >
                <X size={19} />
              </button>
            </div>
            {[
              ...entries.map(([label, href]) => ({ label, href })),
              ...projects.map((p) => ({
                label: p.key + " · " + p.name,
                href: "/projects/" + p.id,
              })),
            ]
              .filter((v) =>
                v.label.toLowerCase().includes(query.toLowerCase()),
              )
              .map((v) => (
                <Link
                  key={v.href}
                  onClick={() => {
                    setSearch(false);
                    setQuery("");
                  }}
                  href={v.href}
                  className="search-result"
                >
                  {v.label}
                  <ChevronRight size={15} />
                </Link>
              ))}
          </dialog>
        )}
      </div>
    </div>
  );
}
