"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { service, workspace } from "./supabase";
import { issueTypes, statuses, priorities, projectStatuses } from "./types";
import { projectKey } from "./domain";
import type { Result } from "./auth-actions";

const uuid = z.uuid();
const short = z.string().trim().min(1).max(180);
const body = z.string().max(16000);
const list = z
  .string()
  .max(1000)
  .transform((value) =>
    value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
  );
const checked = z.preprocess((v) => v === "on", z.boolean());
const optionalId = z.union([uuid, z.literal("").transform(() => null)]);
const date = z.union([z.iso.date(), z.literal("").transform(() => null)]);
const number = z.coerce.number().finite();
const optionalNumber = z.union([
  z.literal("").transform(() => null),
  number.nonnegative(),
]);
const https = z.url({ protocol: /^https$/ }).max(2000);
const optionalUrl = z.union([https, z.literal("")]);
const team = z.object({
  name: short,
  description: body,
  tags: list,
  skills: list,
  capacity: number.int().min(3).max(30),
  avatar_url: optionalUrl,
  published: checked,
});
const project = z.object({
  name: short,
  description: body,
  status: z.enum(projectStatuses),
  starts_on: date,
  due_on: date,
  tags: list,
  lead_id: optionalId.optional(),
});
const issue = z.object({
  title: short,
  description: body,
  parent_id: optionalId,
  status: z.enum(statuses),
  priority: z.enum(priorities),
  assignee_id: optionalId,
  story_points: optionalNumber,
  effort_hours: optionalNumber,
  starts_on: date,
  due_on: date,
  labels: list,
  acceptance_criteria: body,
});
const driveUrl = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (url) => !url || /^https:\/\/(drive|docs)\.google\.com\/\S+$/i.test(url),
    "Paste a Google Drive or Google Docs sharing link.",
  );
const assignmentText = z.string().max(100000);
const assignment = z.object({
  title: short,
  description: body,
  instructions: body,
  template: assignmentText.default(""),
  template_kind: z.enum(["page", "code"]).default("page"),
  type: z.enum(["individual", "team"]),
  deadline: z.iso.datetime({ local: true }),
  max_marks: number.positive().max(999999),
  criteria: body,
  requirements: body,
  batch: checked,
  publish: checked,
});
const textId = z.object({ id: uuid });

function avatarContentType(header: Buffer) {
  if (header.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (header.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")))
    return "image/jpeg";
  if (
    header.toString("ascii", 0, 4) === "RIFF" &&
    header.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}

export async function mutate(_: Result, form: FormData): Promise<Result> {
  const context = await workspace();
  if (!context)
    return { error: "Connect Supabase to enable workspace changes." };
  const { client, user, id: w } = context;
  const raw = Object.fromEntries(form);
  const operation = String(raw.operation);
  let destination: string | undefined;
  let uploaded: string[] = [];
  const parse = <T extends z.ZodType>(schema: T) => schema.parse(raw);
  async function upload(prefix: string, scope: string) {
    const files = form
      .getAll("files")
      .filter((file): file is File => file instanceof File && file.size > 0);
    const attachments: { path: string; filename: string }[] = [];
    if (files.length > 5 || files.some((f) => f.size > 10 * 1024 * 1024))
      throw Error("Upload up to five files of 10 MB each.");
    for (const file of files) {
      const path =
        prefix + "/" + scope + "/" + user.id + "/" + crypto.randomUUID();
      const { error } = await client.storage
        .from("jeera-files")
        .upload(path, file, { contentType: "application/octet-stream" });
      if (error) throw Error(error.message);
      uploaded.push(path);
      attachments.push({ path, filename: file.name.slice(0, 240) });
    }
    return attachments;
  }
  try {
    let result: { error: { message: string } | null; data?: unknown };
    switch (operation) {
      case "team.create": {
        const v = parse(team);
        result = await client.rpc("create_team", {
          w,
          n: v.name,
          d: v.description,
          t: v.tags,
          s: v.skills,
          c: v.capacity,
          a: v.avatar_url || null,
          p: v.published,
        });
        if (result.data) destination = "/teams/" + result.data;
        break;
      }
      case "team.update": {
        const { id, ...v } = parse(team.extend({ id: uuid }));
        result = await client
          .from("teams")
          .update({
            ...v,
            avatar_url: v.avatar_url || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .select("id")
          .single();
        break;
      }
      case "team.request": {
        const v = parse(
          z.object({
            id: uuid,
            user: optionalId,
            kind: z.enum(["request", "invitation"]),
          }),
        );
        result = await client.rpc("team_request", {
          t: v.id,
          u: v.user || user.id,
          k: v.kind,
        });
        break;
      }
      case "team.resolve": {
        const v = parse(
          z.object({
            id: uuid,
            user: uuid,
            kind: z.enum(["request", "invitation"]),
            decision: z.enum(["accepted", "rejected"]),
          }),
        );
        result = await client.rpc("resolve_team_request", {
          t: v.id,
          u: v.user,
          k: v.kind,
          d: v.decision,
        });
        break;
      }
      case "team.transfer": {
        const v = parse(z.object({ id: uuid, user: uuid }));
        result = await client.rpc("transfer_team_lead", { t: v.id, u: v.user });
        break;
      }
      case "team.remove": {
        const v = parse(z.object({ id: uuid, user: uuid }));
        result = await client.rpc("remove_team_member", { t: v.id, u: v.user });
        break;
      }
      case "project.create": {
        const { team_id, ...v } = parse(
          project.extend({ team_id: optionalId.optional() }),
        );
        let lead_id = v.lead_id || null;
        if (!team_id) lead_id = user.id;
        else if (!lead_id) {
          const { data: teamLead } = await client
            .from("team_members")
            .select("user_id")
            .eq("team_id", team_id)
            .eq("role", "lead")
            .maybeSingle();
          lead_id = teamLead?.user_id ?? user.id;
        }
        const baseKey = projectKey(v.name);
        let key = baseKey;
        let saved: unknown = null;
        let lastError: { message: string } | null = null;
        for (let attempt = 0; attempt < 20; attempt++) {
          const { data, error } = await client
            .from("projects")
            .insert({
              ...v,
              lead_id,
              team_id: team_id ?? null,
              key,
              workspace_id: w,
            })
            .select("id")
            .single();
          if (!error) {
            saved = data;
            lastError = null;
            break;
          }
          if (error.code !== "23505") {
            lastError = error;
            break;
          }
          const suffix = String(10 + Math.floor(Math.random() * 90));
          key = (baseKey.slice(0, 2) + suffix).slice(0, 10);
        }
        result = saved
          ? { data: saved, error: null }
          : {
              data: null,
              error: lastError ?? {
                message: "Unable to generate a unique project key.",
              },
            };
        if (result.data)
          destination = "/projects/" + (result.data as { id: string }).id;
        break;
      }
      case "project.update": {
        const { id, ...v } = parse(project.extend({ id: uuid }));
        const patch: Record<string, unknown> = {
          ...v,
          updated_at: new Date().toISOString(),
        };
        if (!v.lead_id) delete patch.lead_id;
        result = await client
          .from("projects")
          .update(patch)
          .eq("id", id)
          .select("id")
          .single();
        break;
      }
      case "project.delete": {
        const { id, confirmation } = parse(
          z.object({ id: uuid, confirmation: short }),
        );
        const { data, error } = await client.rpc("delete_project", {
          w,
          p: id,
          confirmation,
        });
        if (error) throw Error(error.message);
        // The database has committed. Cleanup failures must not invite a second delete.
        try {
          const paths = data as string[];
          if (paths.length) {
            const bucket = service().storage.from("jeera-files");
            for (let i = 0; i < paths.length; i += 1000) {
              const cleanup = await bucket.remove(paths.slice(i, i + 1000));
              if (cleanup.error)
                console.error("Project file cleanup failed", id, cleanup.error);
            }
          }
        } catch (error) {
          console.error("Project file cleanup failed", id, error);
        }
        result = { error: null };
        destination = "/projects";
        break;
      }
      case "project.member": {
        const v = parse(z.object({ id: uuid, user: uuid, remove: checked }));
        result = v.remove
          ? await client
              .from("project_members")
              .delete()
              .eq("project_id", v.id)
              .eq("user_id", v.user)
          : await client
              .from("project_members")
              .insert({ project_id: v.id, user_id: v.user });
        break;
      }
      case "milestone.create": {
        const v = parse(
          z.object({ id: uuid, title: short, due_on: z.iso.date() }),
        );
        result = await client
          .from("project_milestones")
          .insert({ project_id: v.id, title: v.title, due_on: v.due_on });
        break;
      }
      case "milestone.toggle": {
        const v = parse(z.object({ id: uuid, completed: checked }));
        result = await client
          .from("project_milestones")
          .update({ completed: v.completed })
          .eq("id", v.id);
        break;
      }
      case "sprint.create": {
        const v = parse(
          z.object({
            id: uuid,
            name: short,
            starts_on: z.iso.date(),
            ends_on: z.iso.date(),
          }),
        );
        result = await client.from("sprints").insert({
          project_id: v.id,
          name: v.name,
          starts_on: v.starts_on,
          ends_on: v.ends_on,
        });
        break;
      }
      case "sprint.status": {
        const v = parse(
          z.object({
            id: uuid,
            status: z.enum(["Planned", "Active", "Completed"]),
          }),
        );
        result = await client
          .from("sprints")
          .update({ status: v.status })
          .eq("id", v.id);
        break;
      }
      case "sprint.issue": {
        const v = parse(
          z.object({
            id: uuid,
            sprint_id: uuid,
            issue_id: uuid,
            remove: checked,
          }),
        );
        result = v.remove
          ? await client
              .from("sprint_issues")
              .delete()
              .eq("sprint_id", v.sprint_id)
              .eq("issue_id", v.issue_id)
          : await client.from("sprint_issues").insert({
              project_id: v.id,
              sprint_id: v.sprint_id,
              issue_id: v.issue_id,
            });
        break;
      }
      case "issue.create": {
        const v = parse(
          issue.extend({ type: z.enum(issueTypes), project_id: uuid }),
        );
        result = await client.from("issues").insert(v).select("id").single();
        if (result.data && raw.open === "yes")
          destination = "/issues/" + (result.data as { id: string }).id;
        break;
      }
      case "issue.update": {
        const { id, ...v } = parse(issue.extend({ id: uuid }));
        result = await client
          .from("issues")
          .update(v)
          .eq("id", id)
          .select("id")
          .single();
        break;
      }
      case "issue.move": {
        const { id, status } = parse(
          z.object({ id: uuid, status: z.enum(statuses) }),
        );
        result = await client
          .from("issues")
          .update({ status })
          .eq("id", id)
          .select("id")
          .single();
        break;
      }
      case "issue.comment": {
        const v = parse(
          z.object({ id: uuid, body: z.string().trim().min(1).max(8000) }),
        );
        result = await client
          .from("issue_comments")
          .insert({ issue_id: v.id, body: v.body });
        break;
      }
      case "issue.file": {
        const { id } = parse(textId);
        const files = await upload("issue", id);
        if (!files.length) throw Error("Choose a file to attach.");
        result = await client
          .from("issue_attachments")
          .insert(files.map((f) => ({ ...f, issue_id: uuid })));
        break;
      }
      case "assignment.create": {
        const { batch, publish, deadline, ...v } = parse(assignment);
        const recipients = z.array(uuid).parse(form.getAll("recipients"));
        if (!batch && !recipients.length)
          throw Error("Choose at least one recipient before saving.");
        const recovered = raw.recovered
          ? {
              path:
                "reference/" +
                w +
                "/" +
                user.id +
                "/" +
                uuid.parse(raw.recovered),
              filename: z
                .string()
                .trim()
                .min(1)
                .max(240)
                .parse(raw.recovered_filename),
            }
          : null;
        const files = await upload("reference", w);
        if (recovered) files.unshift(recovered);
        result = await client.rpc("create_assignment", {
          w,
          details: { ...v, deadline: deadline + "Z" },
          recipients,
          full_batch: batch,
          publish,
          files,
        });
        if (result.data) destination = "/assignments/" + result.data;
        break;
      }
      case "assignment.publish": {
        const { id } = parse(textId);
        result = await client.rpc("publish_assignment", { a: id });
        break;
      }
      case "assignment.start": {
        const { id } = parse(textId);
        result = await client.rpc("start_assignment", { t: id });
        break;
      }
      case "assignment.draft": {
        const { id, revision, response, drive_url } = parse(
          textId.extend({
            revision: uuid.optional(),
            response: assignmentText.optional(),
            drive_url: driveUrl.optional(),
          }),
        );
        result = await client.rpc("save_assignment_draft", {
          t: id,
          expected: revision ?? null,
          body: response ?? null,
          link: drive_url ?? null,
        });
        break;
      }
      case "assignment.submit": {
        const { id, ...content } = parse(
          z.object({
            id: uuid,
            response: assignmentText,
            revision: uuid.optional(),
            notes: body,
            drive_url: driveUrl.default(""),
            repository_url: optionalUrl,
            deployment_url: optionalUrl,
          }),
        );
        result = await client.rpc("submit_assignment", {
          t: id,
          content,
          files: await upload("submission", id),
        });
        break;
      }
      case "assignment.review": {
        const v = parse(
          z.object({
            id: uuid,
            decision: z.enum([
              "Under Review",
              "Revision Requested",
              "Evaluated",
            ]),
            marks: optionalNumber,
            feedback: body,
          }),
        );
        result = await client.rpc("review_assignment", {
          s: v.id,
          decision: v.decision,
          score: v.marks,
          comments: v.feedback,
        });
        break;
      }
      case "notification.read": {
        const v = parse(z.object({ id: optionalId }));
        let q = client
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .is("read_at", null)
          .eq("workspace_id", w);
        if (v.id) q = q.eq("id", v.id);
        result = await q;
        break;
      }
      case "document.upload": {
        const v = parse(
          z.object({
            kind: z.enum(["assignment", "document"]),
            project_id: uuid,
            title: z.string().trim().max(200),
            notes: body,
          }),
        );
        const shared = await client.rpc("can_share_project_files", {
          w,
          p: v.project_id,
        });
        if (shared.error) throw Error(shared.error.message);
        if (!shared.data)
          throw Error("Choose a shared team project you can access.");
        const files = form
          .getAll("files")
          .filter(
            (file): file is File => file instanceof File && file.size > 0,
          );
        const attachments = await upload("project-documents", v.project_id);
        if (!attachments.length) throw Error("Choose a file to upload.");
        const rows = attachments.map((attachment, index) => ({
          workspace_id: w,
          project_id: v.project_id,
          uploaded_by: user.id,
          kind: v.kind,
          title:
            v.title && attachments.length === 1
              ? v.title
              : v.title
                ? (v.title + " · " + attachment.filename).slice(0, 200)
                : attachment.filename.slice(0, 200),
          notes: v.notes,
          path: attachment.path,
          filename: attachment.filename,
          mime_type: files[index]?.type || null,
          size_bytes: files[index]?.size ?? null,
        }));
        result = await client
          .from("workspace_documents")
          .insert(rows)
          .select("id");
        destination = "/documents?project=" + v.project_id;
        break;
      }
      case "document.delete": {
        const { id } = parse(textId);
        const document = await client
          .from("workspace_documents")
          .select("path,uploaded_by")
          .eq("id", id)
          .eq("workspace_id", w)
          .maybeSingle();
        if (document.error) throw Error(document.error.message);
        if (!document.data) throw Error("Document not found");
        if (document.data.uploaded_by !== user.id && !context.mentor)
          throw Error("You can only delete files you shared.");
        const removal = await client.storage
          .from("jeera-files")
          .remove([document.data.path]);
        if (removal.error) throw Error(removal.error.message);
        result = await client
          .from("workspace_documents")
          .delete()
          .eq("id", id)
          .eq("workspace_id", w)
          .select("id")
          .single();
        break;
      }
      case "todo.create": {
        const v = parse(z.object({ title: z.string().trim().min(1).max(240) }));
        result = await client
          .from("personal_todos")
          .insert({ workspace_id: w, user_id: user.id, title: v.title })
          .select("id")
          .single();
        break;
      }
      case "todo.toggle": {
        const v = parse(z.object({ id: uuid, completed: checked }));
        result = await client
          .from("personal_todos")
          .update({
            completed: v.completed,
            updated_at: new Date().toISOString(),
          })
          .eq("id", v.id)
          .eq("user_id", user.id)
          .select("id")
          .single();
        break;
      }
      case "todo.rename": {
        const v = parse(
          z.object({ id: uuid, title: z.string().trim().min(1).max(240) }),
        );
        result = await client
          .from("personal_todos")
          .update({ title: v.title, updated_at: new Date().toISOString() })
          .eq("id", v.id)
          .eq("user_id", user.id)
          .select("id")
          .single();
        break;
      }
      case "todo.delete": {
        const { id } = parse(textId);
        result = await client
          .from("personal_todos")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);
        break;
      }
      case "profile.update": {
        const v = parse(
          z.object({
            full_name: short,
            username: z
              .string()
              .regex(/^[a-zA-Z0-9_-]{3,30}$/)
              .transform((v) => v.toLowerCase()),
            bio: body,
            skills: list,
            interests: list,
          }),
        );
        result = await client
          .from("profiles")
          .update({ ...v, updated_at: new Date().toISOString() })
          .eq("id", user.id);
        break;
      }
      case "profile.avatar": {
        const file = form.get("avatar");
        if (
          !(file instanceof File) ||
          !file.size ||
          file.size > 5 * 1024 * 1024
        )
          throw Error("Choose a profile picture up to 5 MB.");
        const contentType = avatarContentType(
          Buffer.from(await file.slice(0, 12).arrayBuffer()),
        );
        if (!contentType) throw Error("Choose a PNG, JPEG, or WebP image.");
        const avatars = client.storage.from("jeera-avatars");
        const folder = user.id + "/";
        const path =
          folder + crypto.randomUUID() + "." + contentType.split("/")[1];
        const uploadResult = await avatars.upload(path, file, { contentType });
        if (uploadResult.error) throw Error(uploadResult.error.message);
        const url = avatars.getPublicUrl(path).data.publicUrl;
        result = await client
          .from("profiles")
          .update({ avatar_url: url, updated_at: new Date().toISOString() })
          .eq("id", user.id)
          .select("id")
          .single();
        if (result.error) {
          await avatars.remove([path]);
          break;
        }
        const previous = context.profile?.avatar_url;
        const prefix = avatars.getPublicUrl(folder).data.publicUrl;
        if (previous?.startsWith(prefix)) {
          const oldPath = previous.slice(prefix.length);
          if (/^[0-9a-f-]+\.(png|jpeg|webp)$/.test(oldPath))
            await avatars.remove([folder + oldPath]);
        }
        break;
      }
      case "mentor.invite": {
        const { email } = parse(
          z.object({ email: z.email().transform((v) => v.toLowerCase()) }),
        );
        result = await client.from("invitations").upsert(
          {
            workspace_id: w,
            email,
            created_by: user.id,
            expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
            redeemed_at: null,
          },
          { onConflict: "workspace_id,email" },
        );
        break;
      }
      case "mentor.access": {
        const v = parse(z.object({ id: uuid, active: checked }));
        result = await client
          .from("workspace_members")
          .update({ active: v.active })
          .eq("workspace_id", w)
          .eq("user_id", v.id)
          .select("user_id")
          .single();
        break;
      }
      case "mentor.settings": {
        const v = parse(
          z.object({
            name: short,
            max_team_size: number.int().min(3).max(30),
            story_points: list
              .transform((arr) => arr.map(Number))
              .pipe(z.array(z.number().int().positive()).min(1).max(12)),
          }),
        );
        result = await client
          .from("workspaces")
          .update(v)
          .eq("id", w)
          .select("id")
          .single();
        break;
      }
      case "announcement.save": {
        const { id, ...v } = parse(
          z.object({ id: optionalId, title: short, body }),
        );
        result = id
          ? await client
              .from("announcements")
              .update({ ...v, updated_at: new Date().toISOString() })
              .eq("id", id)
          : await client
              .from("announcements")
              .insert({ ...v, workspace_id: w });
        break;
      }
      case "announcement.delete": {
        const { id } = parse(textId);
        result = await client.from("announcements").delete().eq("id", id);
        break;
      }
      default:
        return { error: "Unknown workspace action." };
    }
    if (result.error) throw Error(result.error.message);
    uploaded = [];
  } catch (error) {
    if (uploaded.length)
      await client.storage.from("jeera-files").remove(uploaded);
    if (error instanceof z.ZodError)
      return {
        error: error.issues
          .map((i) => i.path.join(".") + " " + i.message)
          .join("; "),
      };
    return {
      error:
        error instanceof Error ? error.message : "Unable to save your changes.",
    };
  }
  revalidatePath("/", "layout");
  if (destination) redirect(destination);
  return { success: "Changes saved." };
}
