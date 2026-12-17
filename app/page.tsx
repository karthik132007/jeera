import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUp,
  ArrowDown,
  GitMerge,
  Layers3,
  FolderOpen,
  GitBranch,
  Users,
  Orbit,
  CircleCheck,
  ClipboardCheck,
} from "lucide-react";
import { BrandMark } from "@/components/brand";
import { LandingMobileMenu } from "@/components/landing-mobile-menu";
import { ProjectPreview } from "@/components/project-preview";
import { session } from "@/lib/supabase";
import "@fontsource-variable/geist";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./landing.css";

const features = [
  [
    Layers3,
    "Issue hierarchy",
    "Break an epic into stories, tasks, and subtasks. See progress roll up as work gets done.",
  ],
  [
    Orbit,
    "Sprints and milestones",
    "Set a sprint goal, estimate stories, and see what’s due before the next release.",
  ],
  [
    GitBranch,
    "GitHub integration",
    "Mention an issue key in a branch or pull request to connect code changes to the work behind them.",
  ],
  [
    Users,
    "Team spaces",
    "Bring teammates into a shared project and keep personal projects private.",
  ],
  [
    FolderOpen,
    "Project files",
    "Find the brief, design notes, and handoff files in the team’s project folder.",
  ],
  [
    ClipboardCheck,
    "Assignment reviews",
    "Submit work as a team or individually. Mentors can review each version and leave feedback.",
  ],
] as const;

function Wordmark() {
  return (
    <Link href="/" className="home-logo" aria-label="JEERA home">
      <BrandMark size={37} />
      Jeera
    </Link>
  );
}

function StartLink() {
  return (
    <Link className="home-button" href="/register">
      Get started free <ArrowRight size={17} />
    </Link>
  );
}

export default async function LandingPage() {
  if (await session()) redirect("/dashboard");
  return (
    <div className="landing" id="top">
      <header className="home-header">
        <div className="home-width">
          <Wordmark />
          <nav aria-label="Primary">
            <a href="#product">Product</a>
            <a href="#workflow">Workflow</a>
            <a href="#features">Features</a>
          </nav>
          <div className="home-account">
            <Link href="/login">Sign in</Link>
            <Link className="home-button" href="/register">
              Get started <ArrowRight size={15} />
            </Link>
          </div>
          <LandingMobileMenu />
        </div>
      </header>
      <main>
        <section className="home-width home-hero">
          <div className="home-copy">
            <p className="home-kicker">
              Project management for engineering teams
            </p>
            <h1>
              Plan smarter.
              <br />
              <em>Ship together.</em>
            </h1>
            <p className="home-lead">
              Jeera brings issues, sprints, and GitHub activity into one
              workspace so your team always knows what’s next.
            </p>
            <div className="home-actions">
              <StartLink />
              <a href="#product" className="home-button secondary">
                Explore product <ArrowDown size={16} />
              </a>
            </div>
          </div>
          <div className="home-scene" aria-hidden="true">
            <div className="home-orbit">
              <i />
              <i />
            </div>
            <Image
              src="/hero-colosseum.png"
              alt=""
              width={1152}
              height={768}
              preload
              sizes="(max-width: 760px) 144vw, 68vw"
            />
            <span className="scene-note merged">
              <GitMerge size={17} />
              Pull request merged
            </span>
            <span className="scene-note complete">
              <CircleCheck size={17} />
              Sprint complete
            </span>
          </div>
        </section>
        <ProjectPreview />
        <section className="home-width home-flow" id="workflow">
          <div>
            <p className="home-kicker">Workflow</p>
            <h2>
              From first issue
              <br />
              to <em>final merge.</em>
            </h2>
          </div>
          <ol>
            <li>
              <h3>Map out the release</h3>
              <p>
                Turn a goal into issues, assign owners, and choose what fits in
                the next sprint.
              </p>
            </li>
            <li>
              <h3>Keep the board moving</h3>
              <p>
                Move tasks through review and spot what needs attention before
                standup.
              </p>
            </li>
            <li>
              <h3>Review the code in context</h3>
              <p>
                Follow commits, pull requests, and reviews alongside the project
                they belong to.
              </p>
            </li>
          </ol>
        </section>
        <section className="home-width home-tools" id="features">
          <p className="home-kicker">Features</p>
          <h2>
            Inside your <em>workspace.</em>
          </h2>
          <div>
            {features.map(([Icon, title, detail]) => (
              <article key={title}>
                <Icon size={25} strokeWidth={1.6} />
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="home-cta">
          <h2>
            Ready to <em>build?</em>
          </h2>
          <StartLink />
        </section>
      </main>
      <footer className="home-footer">
        <div className="home-width">
          <Wordmark />
          <nav aria-label="Workspace">
            <Link href="/login">Student sign in</Link>
            <Link href="/login?portal=mentor">Mentor portal</Link>
            <Link href="/register">Create account</Link>
          </nav>
          <a href="#top">
            Back to top <ArrowUp size={14} />
          </a>
          <small>© {new Date().getFullYear()} JEERA</small>
        </div>
        <div className="footer-art" aria-hidden="true" />
      </footer>
    </div>
  );
}
