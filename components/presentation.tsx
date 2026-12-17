import Link from "next/link";
import { ArrowRight, Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { avatarStyle, displayDate, initial } from "@/lib/domain";
import type { Activity, Profile } from "@/lib/types";

export function PageHead({
  title,
  description,
  actions,
  kicker,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  kicker?: string;
}) {
  return (
    <div className="page-head">
      <div>
        {kicker && <div className="eyebrow">{kicker}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
export function Panel({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      {title && (
        <header className="panel-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function Empty({
  title,
  detail,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  detail?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={21} />
      </div>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Avatar({ person }: { person?: Profile }) {
  const style = avatarStyle(person?.avatar_url);
  return (
    <span
      className="avatar"
      title={person?.full_name || "Unassigned"}
      style={style}
    >
      {style
        ? ""
        : person
          ? initial(person.full_name || person.username || "Student")
          : "–"}
    </span>
  );
}
export function More({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link className="more" href={href}>
      {children}
      <ArrowRight size={14} />
    </Link>
  );
}
export function Timeline({
  activity,
  profiles = [],
}: {
  activity: Activity[];
  profiles?: Profile[];
}) {
  if (!activity.length)
    return (
      <Empty
        title="No activity yet"
        detail="Updates will appear here as work moves forward."
      />
    );
  return (
    <div className="timeline">
      {activity.map((a) => (
        <div key={a.id}>
          <Avatar person={profiles.find((p) => p.id === a.actor_id)} />
          <div>
            {a.issue_id ? (
              <Link href={"/issues/" + a.issue_id}>{a.detail}</Link>
            ) : (
              <strong>{a.detail}</strong>
            )}
            <small>
              {a.action.replaceAll(".", " ")} · {displayDate(a.created_at)}
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}
export function Meter({ value }: { value: number }) {
  return (
    <div
      className="meter"
      role="progressbar"
      aria-label="Completion"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <span style={{ width: value + "%" }} />
    </div>
  );
}
export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
