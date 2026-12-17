import { redirect } from "next/navigation";
import { ArrowRight, GitBranch } from "lucide-react";
import { Brand } from "@/components/brand";
import { githubIdentityNotice } from "@/components/github-profile";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-actions";
import { githubIdentityConfigured } from "@/lib/github";
import { workspace } from "@/lib/supabase";

export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ github?: string }>;
}) {
  const [ctx, query] = await Promise.all([workspace(), searchParams]);
  if (!ctx) redirect("/login");
  if (
    ctx.profile?.github_onboarding_complete !== false ||
    !githubIdentityConfigured()
  )
    redirect(ctx.mentor ? "/mentor" : "/dashboard");

  return (
    <main className="github-onboarding">
      <section
        className="github-onboarding-card"
        aria-labelledby="github-onboarding-title"
      >
        <Brand />
        <div className="github-onboarding-content">
          <span className="github-onboarding-icon">
            <GitBranch size={25} />
          </span>
          <h1 id="github-onboarding-title">Connect your GitHub</h1>
          <p className="muted">
            Link your GitHub account to bring your profile and commit activity
            into JEERA.
          </p>
          {query.github && (
            <p role="alert" className="error-text">
              {githubIdentityNotice(query.github)}
            </p>
          )}
          <form action="/api/github/start">
            <input type="hidden" name="flow" value="onboarding" />
            <Button className="button-block">
              Connect GitHub <ArrowRight size={16} />
            </Button>
          </form>
          <form action={signOut}>
            <Button variant="ghost">Sign out</Button>
          </form>
        </div>
      </section>
    </main>
  );
}
