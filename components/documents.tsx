import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronRight,
  Download,
  FileText,
  Folder,
  FolderOpen,
  GitFork,
} from "lucide-react";
import { rows, workspaceProjects, type Context } from "@/lib/supabase";
import { displayDate } from "@/lib/domain";
import type { WorkspaceDocument } from "@/lib/types";
import { ActionForm, Dialog, Field, Files, Select, TextArea } from "./forms";
import { Badge, Empty, PageHead, Panel } from "./presentation";
import { Button } from "./ui/button";

const folderUrl = (id: string) => "/documents?project=" + id;
const alphabetic = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export async function Documents({
  ctx,
  projectId,
}: {
  ctx: Context;
  projectId?: string;
}) {
  const projects = (await workspaceProjects(ctx))
    .filter((project) => project.team_id !== null)
    .sort((a, b) => alphabetic.compare(a.name, b.name));
  const project = projects.find((item) => item.id === projectId);
  if (projectId && !project) notFound();

  const documents = project
    ? await rows<WorkspaceDocument>(
        ctx.client
          .from("workspace_documents")
          .select("*")
          .eq("workspace_id", ctx.id)
          .eq("project_id", project.id)
          .order("title"),
      )
    : [];
  documents.sort((a, b) => alphabetic.compare(a.title, b.title));
  const signed = await Promise.all(
    documents.map(async (document) => ({
      document,
      result: await ctx.client.storage
        .from("jeera-files")
        .createSignedUrl(document.path, 3600, { download: document.filename }),
    })),
  );

  const upload = projects.length > 0 && (
    <Dialog title="Share files" trigger="Share files">
      <ActionForm
        operation="document.upload"
        hidden={project ? { project_id: project.id } : undefined}
        label="Share files"
      >
        {project ? (
          <p className="muted">Share with members of {project.name}.</p>
        ) : (
          <Select
            label="Project folder"
            name="project_id"
            options={projects.map(({ id, name, key }) => ({
              value: id,
              label: name + " · " + key,
            }))}
            blank="Choose a project"
            required
          />
        )}
        <Select
          label="File type"
          name="kind"
          value="document"
          options={[
            { value: "document", label: "Document" },
            { value: "assignment", label: "Assignment" },
          ]}
        />
        <Field label="Title (optional)" name="title" />
        <TextArea label="Notes" name="notes" />
        <Files label="Files" />
      </ActionForm>
    </Dialog>
  );

  return (
    <>
      <PageHead
        title="Documents"
        description="Browse files shared in your team projects."
        actions={upload}
      />
      <div className="docs-explorer">
        <Panel title="Project folders" className="docs-sidebar">
          <nav aria-label="Project folders">
            <Link
              href="/documents"
              aria-current={!project ? "page" : undefined}
            >
              <FolderOpen size={16} />
              <strong>All projects</strong>
            </Link>
            {projects.map((item) => (
              <Link
                key={item.id}
                href={folderUrl(item.id)}
                aria-current={item.id === projectId ? "page" : undefined}
                title={item.name}
              >
                <Folder size={16} />
                <span>{item.name}</span>
              </Link>
            ))}
          </nav>
        </Panel>
        <Panel className="docs-main">
          <nav className="docs-path" aria-label="Folder path">
            <Link href="/documents">Documents</Link>
            {project && (
              <>
                <ChevronRight size={14} />
                <strong aria-current="page">{project.name}</strong>
              </>
            )}
          </nav>
          {project ? (
            <>
              <div className="docs-folder-head">
                <span className="docs-folder-icon">
                  <FolderOpen size={23} />
                </span>
                <div>
                  <h2>{project.name}</h2>
                  <p className="muted">
                    {project.key} · {documents.length}{" "}
                    {documents.length === 1 ? "file" : "files"}
                  </p>
                </div>
              </div>
              {signed.length ? (
                <ul className="docs-files">
                  {signed.map(({ document, result }) => {
                    const url = result.data?.signedUrl;
                    const canDelete =
                      ctx.mentor || document.uploaded_by === ctx.user.id;
                    return (
                      <li className="list-line document-row" key={document.id}>
                        <div className="document-main">
                          <span className="document-icon">
                            <FileText size={17} />
                          </span>
                          <div className="document-copy">
                            {url ? (
                              <a className="document-title" href={url}>
                                {document.title}
                              </a>
                            ) : (
                              <strong className="document-title">
                                {document.title}
                              </strong>
                            )}
                            <small>
                              {[
                                document.filename !== document.title &&
                                  document.filename,
                                document.size_bytes !== null &&
                                  formatSize(document.size_bytes),
                                displayDate(document.created_at),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            {document.notes && (
                              <p className="preserve document-notes">
                                {document.notes}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="row-actions">
                          <Badge
                            tone={
                              document.kind === "assignment" ? "blue" : "violet"
                            }
                          >
                            {document.kind === "assignment"
                              ? "Assignment"
                              : "Document"}
                          </Badge>
                          {url ? (
                            <Button asChild variant="outline">
                              <a
                                href={url}
                                aria-label={"Download " + document.title}
                              >
                                <Download size={14} /> Download
                              </a>
                            </Button>
                          ) : (
                            <small>Download unavailable</small>
                          )}
                          {canDelete && (
                            <ActionForm
                              compact
                              operation="document.delete"
                              hidden={{ id: document.id }}
                              label="Delete"
                              variant="ghost"
                              confirm="Delete this file?"
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Empty
                  title="This folder is empty"
                  detail="Share a file to add it to this project."
                  icon={FolderOpen}
                />
              )}
            </>
          ) : projects.length ? (
            <ul className="docs-folders">
              {projects.map(({ id, key, name }) => (
                <li key={id}>
                  <Link href={folderUrl(id)}>
                    <span className="docs-folder-icon">
                      <Folder size={22} />
                    </span>
                    <div>
                      <strong>{name}</strong>
                      <small>
                        <GitFork size={12} />
                        {key}
                      </small>
                    </div>
                    <ChevronRight className="docs-folder-arrow" size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title="No team project folders"
              detail="Folders appear here when you have access to a team project."
              icon={FolderOpen}
            />
          )}
        </Panel>
      </div>
    </>
  );
}
