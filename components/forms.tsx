"use client";
import { useActionState, useId, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { mutate } from "@/lib/actions";
import { Button } from "./ui/button";

export function ActionForm({
  operation,
  hidden = {},
  children,
  label = "Save changes",
  compact = false,
  disabled = false,
  preserveValues = false,
  confirm,
  variant = "default",
}: {
  operation: string;
  hidden?: Record<string, string>;
  children?: ReactNode;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  preserveValues?: boolean;
  confirm?: string;
  variant?: "default" | "outline" | "ghost";
}) {
  const [state, action, pending] = useActionState(mutate, {});
  return (
    <form
      action={action}
      onReset={preserveValues ? (event) => event.preventDefault() : undefined}
      className={compact ? "inline-form" : "form-stack"}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <input type="hidden" name="operation" value={operation} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <Button variant={variant} disabled={pending || disabled}>
        {pending ? "Saving…" : label}
      </Button>
      {state.error && (
        <p role="alert" className="error-text">
          {state.error}
        </p>
      )}
      {state.success && (
        <div className="toast" role="status">
          {state.success}
        </div>
      )}
    </form>
  );
}
export function Dialog({
  title,
  trigger,
  children,
  variant = "default",
}: {
  title: string;
  trigger: string;
  children: ReactNode;
  variant?: "outline" | "default";
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        <Plus size={16} />
        {trigger}
      </Button>
      {open && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          className="dialog"
          aria-labelledby={titleId}
          onClose={() => setOpen(false)}
        >
          <div className="dialog-head">
            <h2 id={titleId}>{title}</h2>
            <Button
              type="button"
              variant="ghost"
              aria-label="Close dialog"
              onClick={() => setOpen(false)}
            >
              <X size={18} />
            </Button>
          </div>
          {children}
        </dialog>
      )}
    </>
  );
}
export function Field({
  label,
  name,
  type = "text",
  value,
  placeholder,
  required = false,
  min,
  max,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number | null;
  placeholder?: string;
  required?: boolean;
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value ?? undefined}
        placeholder={placeholder}
        required={required}
        min={min}
        max={max}
        step={type === "number" ? "any" : undefined}
      />
    </label>
  );
}
export function TextArea({
  label,
  name,
  value,
  required = false,
  placeholder,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <textarea
        name={name}
        defaultValue={value}
        required={required}
        placeholder={placeholder}
        rows={3}
      />
    </label>
  );
}
export type Option = string | { value: string; label: string };
export function Select({
  label,
  name,
  options,
  value,
  blank,
  required = false,
  multiple = false,
}: {
  label: string;
  name: string;
  options: readonly Option[];
  value?: string | null;
  blank?: string;
  required?: boolean;
  multiple?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        name={name}
        defaultValue={multiple ? [] : (value ?? (blank ? "" : undefined))}
        required={required}
        multiple={multiple}
      >
        {blank && <option value="">{blank}</option>}
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o}>{o}</option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
export function Check({
  name,
  label,
  checked,
}: {
  name: string;
  label: string;
  checked?: boolean;
}) {
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  );
}
export function Files({ label = "Attachments" }: { label?: string }) {
  return (
    <label>
      {label}
      <input type="file" name="files" multiple />
    </label>
  );
}
