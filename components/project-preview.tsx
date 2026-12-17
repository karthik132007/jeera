"use client";

import { useState } from "react";
import {
  Box,
  ChevronRight,
  Columns3,
  List,
  GitBranch,
  GitMerge,
  GitPullRequest,
  GitCommitHorizontal,
  CircleDashed,
  CircleCheck,
  CircleDot,
  Flag,
} from "lucide-react";

const views = { Board: Columns3, List, GitHub: GitBranch };
const columns = [
  {
    label: "To do",
    Icon: CircleDashed,
    cards: [
      ["ATL-24", "Design onboarding flow", "Design", "AL"],
      ["ATL-28", "Add workspace search", "Frontend", "SK"],
    ],
  },
  {
    label: "In progress",
    Icon: CircleDot,
    cards: [
      ["ATL-18", "Build authentication API", "Backend", "JM"],
      ["ATL-22", "Refine mobile navigation", "Design", "AL"],
    ],
  },
  {
    label: "Done",
    Icon: CircleCheck,
    cards: [
      ["ATL-12", "Set up CI pipeline", "DevOps", "SK"],
      ["ATL-15", "Create project dashboard", "Frontend", "JM"],
    ],
  },
];
const activity = [
  [GitPullRequest, "ATL-18", "Open pull request for authentication endpoints"],
  [GitCommitHorizontal, "ATL-22", "Adjust navigation spacing on small screens"],
  [GitMerge, "ATL-15", "Merge dashboard into main"],
  [GitMerge, "ATL-12", "Merge CI workflow into main"],
] as const;

export function ProjectPreview() {
  const [view, setView] = useState<keyof typeof views>("Board");
  return (
    <section
      id="product"
      className="home-width demo-frame"
      aria-label="Interactive sample project"
    >
      <div className="demo-window">
        <div className="demo-header">
          <div className="demo-title">
            <Box size={20} /> Atlas <ChevronRight size={14} />{" "}
            <span>Sprint 04</span>
          </div>
          <div className="demo-switch" role="group" aria-label="Project view">
            {Object.entries(views).map(([name, Icon]) => (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => setView(name as keyof typeof views)}
              >
                <Icon size={15} />
                {name}
              </button>
            ))}
          </div>
          <div className="demo-team" aria-label="Team members">
            {["AL", "JM", "SK"].map((initials) => (
              <span key={initials} data-person={initials}>
                {initials}
              </span>
            ))}
          </div>
        </div>
        {view === "GitHub" ? (
          <ul className="demo-feed">
            {activity.map(([Icon, key, title]) => (
              <li key={key}>
                <Icon size={17} />
                <small>{key}</small>
                {title}
              </li>
            ))}
          </ul>
        ) : (
          <div className={view === "Board" ? "demo-board" : "demo-list"}>
            {columns.map(({ label, Icon, cards }) => (
              <div key={label}>
                <h3>
                  <Icon size={16} />
                  {label}
                  <small>{cards.length}</small>
                </h3>
                {cards.map(([key, title, tag, person]) => (
                  <div className="demo-card" key={key}>
                    <small>{key}</small>
                    <strong>{title}</strong>
                    <div>
                      <span>{tag}</span>
                      <Flag size={13} />
                      <span data-person={person}>{person}</span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
