"use client";
import type { Submission } from "@/lib/types";
import { useFormStatus } from "react-dom";
import { useState } from "react";
import {
  ActionForm,
  Check,
  Dialog,
  Field,
  Files,
  Select,
  TextArea,
  type Option,
} from "./forms";
export function AssignmentForm({
  students,
  teams,
}: {
  students: Option[];
  teams: Option[];
}) {
  const [type, setType] = useState("individual");
  return (
    <ActionForm
      operation="assignment.create"
      label="Save assignment"
      hidden={{ type }}
    >
      <Field name="title" label="Title" required />
      <TextArea name="description" label="Description" required />
      <TextArea name="instructions" label="Instructions" required />
      <div className="form-grid">
        <label>
          Assignment type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="individual">Individual</option>
            <option value="team">Team-based</option>
          </select>
        </label>
        <Field
          name="deadline"
          label="Deadline (UTC)"
          type="datetime-local"
          required
        />
        <Field
          name="max_marks"
          label="Maximum marks"
          type="number"
          min={0.01}
          required
        />
      </div>
      <Check
        name="batch"
        label={
          type === "team" ? "Assign to all teams" : "Assign to all students"
        }
        checked
      />
      <Select
        key={type}
        name="recipients"
        label={type === "team" ? "Select teams" : "Select students"}
        options={type === "team" ? teams : students}
        multiple
      />
      <TextArea name="criteria" label="Evaluation criteria" />
      <TextArea name="requirements" label="Submission requirements" />
      <label>
        Starter template (optional)
        <select name="template_kind">
          <option value="page">Page · text or Markdown</option>
          <option value="code">Code</option>
        </select>
      </label>
      <textarea
        aria-label="Template content"
        name="template"
        rows={8}
        maxLength={100000}
        placeholder="Paste a worksheet, page outline or starter code. Each student or team can edit a separate copy."
      />
      <Files label="Starter or reference files" />
      <small>
        Students can download PDFs, Word documents, ZIPs and other files, then
        upload their edited copies.
      </small>
      <Check name="publish" label="Publish and notify recipients" checked />
    </ActionForm>
  );
}

export function AssignmentEditor({
  id,
  draft,
  code,
  team,
  latest,
}: {
  id: string;
  draft: { response: string; revision: string; updated_at: string };
  code: boolean;
  team: boolean;
  latest?: Submission;
}) {
  const [response, setResponse] = useState(draft.response);
  const hidden = { id, revision: draft.revision };
  return (
    <div className="padded">
      <ActionForm
        operation="assignment.draft"
        hidden={hidden}
        label="Save draft"
        variant="outline"
      >
        <label>
          {team ? "Shared team draft" : "Your private draft"}
          <DraftText
            response={response}
            setResponse={setResponse}
            code={code}
          />
        </label>
        <small>
          {response !== draft.response
            ? "Unsaved edits · Save before leaving this page."
            : "Saved " +
              new Date(draft.updated_at)
                .toISOString()
                .slice(0, 16)
                .replace("T", " ") +
              " UTC"}{" "}
          · Mentors see your work after submission.
        </small>
      </ActionForm>
      <div className="row-actions">
        <Dialog
          title="Submit work"
          trigger={latest ? "Submit revision" : "Submit work"}
        >
          <ActionForm
            operation="assignment.submit"
            hidden={hidden}
            label="Submit version"
          >
            <Field
              label="Google Drive link"
              name="drive_url"
              type="url"
              placeholder="https://drive.google.com/…"
              value={latest?.drive_url}
            />
            <small>
              Share the file or folder with your mentor as a Viewer, then paste
              the link here. A link alone is enough to submit.
            </small>
            <label>
              Current draft
              <textarea
                name="response"
                rows={6}
                readOnly
                value={response}
                className={code ? "assignment-code" : undefined}
              />
            </label>
            <Field
              label="GitHub repository URL"
              name="repository_url"
              type="url"
              value={latest?.repository_url}
            />
            <Field
              label="Deployment URL"
              name="deployment_url"
              type="url"
              value={latest?.deployment_url}
            />
            <TextArea label="Notes" name="notes" />
            <Files label="Completed files" />
            <small>
              Attachments are optional. Your current text will be included even
              if you haven’t saved it.
            </small>
          </ActionForm>
        </Dialog>
      </div>
    </div>
  );
}

function DraftText({
  response,
  setResponse,
  code,
}: {
  response: string;
  setResponse: (value: string) => void;
  code: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <textarea
      rows={14}
      maxLength={100000}
      name="response"
      value={response}
      readOnly={pending}
      onChange={(event) => setResponse(event.target.value)}
      spellCheck={!code}
      className={code ? "assignment-code" : undefined}
      placeholder="Write your answer here or attach your edited files when submitting."
    />
  );
}
