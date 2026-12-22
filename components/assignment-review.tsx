"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { mutate } from "@/lib/actions";
import type { Evaluation, Submission } from "@/lib/types";
import { Badge } from "./presentation";
import { Button } from "./ui/button";

export function SubmissionRow({
  name,
  members,
  latest,
  review,
  maximum,
  status,
  children,
}: {
  name: string;
  members: string[];
  latest?: Pick<Submission, "id" | "drive_url" | "version">;
  review?: Evaluation;
  maximum: number;
  status: string;
  children: ReactNode;
}) {
  const formId = useId();
  const [expanded, setExpanded] = useState(false);
  const [decision, setDecision] = useState("Evaluated");
  const [result, action, pending] = useActionState(mutate, {});
  const editable =
    latest && status !== "Evaluated" && status !== "Revision Requested";
  const grading = decision === "Evaluated";
  return (
    <>
      <tr>
        <td>
          <strong>{name}</strong>
          {members.map((member, index) => (
            <small key={index}>{member}</small>
          ))}
          {latest && (
            <button
              type="button"
              className="review-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Hide work" : "View work"} · v{latest.version}
            </button>
          )}
        </td>
        <td>
          <Badge tone={latest ? "green" : "amber"}>
            {latest ? "Submitted" : "Not submitted"}
          </Badge>
          {status !== "Published" && status !== "Submitted" && (
            <small>{status}</small>
          )}
        </td>
        <td>
          {latest?.drive_url ? (
            <a href={latest.drive_url} target="_blank" rel="noreferrer">
              Open Drive ↗
            </a>
          ) : (
            "—"
          )}
        </td>
        {editable ? (
          <>
            <td>
              <input
                form={formId}
                aria-label={"Marks for " + name}
                name="marks"
                type="number"
                min={0}
                max={maximum}
                step="0.01"
                placeholder={"/ " + maximum}
                disabled={!grading || pending}
                required={grading}
              />
            </td>
            <td>
              <textarea
                form={formId}
                aria-label={"Feedback for " + name}
                name="feedback"
                rows={2}
                maxLength={16000}
                placeholder="Add feedback"
                readOnly={pending}
              />
            </td>
            <td>
              <form
                id={formId}
                action={action}
                onReset={(event) => event.preventDefault()}
              >
                <input
                  type="hidden"
                  name="operation"
                  value="assignment.review"
                />
                <input type="hidden" name="id" value={latest.id} />
                {!grading && <input type="hidden" name="marks" value="" />}
                <select
                  name="decision"
                  aria-label={"Decision for " + name}
                  value={decision}
                  onChange={(event) => setDecision(event.target.value)}
                  disabled={pending}
                >
                  <option value="Evaluated">Grade</option>
                  <option value="Under Review">Under review</option>
                  <option value="Revision Requested">Request revision</option>
                </select>
                <Button disabled={pending} type="submit">
                  {pending ? "Saving…" : grading ? "Save grade" : "Save review"}
                </Button>
                {result.error && (
                  <small role="alert" className="error-text">
                    {result.error}
                  </small>
                )}
                {result.success && <small role="status">Review saved</small>}
              </form>
            </td>
          </>
        ) : (
          <>
            <td>
              {review?.marks != null ? review.marks + " / " + maximum : "—"}
            </td>
            <td className="preserve">{review?.feedback || "—"}</td>
            <td>
              {latest
                ? status === "Evaluated"
                  ? "Graded"
                  : "Awaiting revision"
                : "—"}
            </td>
          </>
        )}
      </tr>
      {expanded && latest && (
        <tr>
          <td colSpan={6}>{children}</td>
        </tr>
      )}
    </>
  );
}
