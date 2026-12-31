import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { workspace } from "@/lib/supabase";
import {
  githubAppConfig,
  githubIdentityConfigured,
  githubOAuthConfig,
  callback,
} from "@/lib/github";
import { appUrl } from "@/lib/config";
export async function GET(request: Request) {
  const ctx = await workspace();
  const config = githubOAuthConfig();
  if (!ctx || !config)
    return new Response("Configure the GitHub OAuth credentials first.", {
      status: 503,
    });
  const search = new URL(request.url).searchParams;
  const pid = search.get("project");
  const onboarding = !pid && search.get("flow") === "onboarding";
  const repo =
    search
      .get("repo")
      ?.trim()
      .replace(/^https:\/\/github\.com\//i, "")
      .replace(/\/$/, "")
      .replace(/\.git$/i, "") ?? null;
  if (!githubIdentityConfigured())
    return NextResponse.redirect(
      new URL(onboarding ? "/onboarding" : "/profile?github=failed", appUrl()),
    );
  if (pid) {
    if (!githubAppConfig())
      return new Response(
        "Configure the GitHub App installation credentials first.",
        {
          status: 503,
        },
      );
    if (
      !z.uuid().safeParse(pid).success ||
      !repo ||
      !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo) ||
      repo.endsWith("/.") ||
      repo.endsWith("/..")
    )
      return new Response("Enter a GitHub repository as owner/name.", {
        status: 400,
      });
    const { data } = await ctx.client.rpc("manages_project", { p: pid });
    if (!data)
      return new Response("Project lead access required.", { status: 403 });
  }
  const state = crypto.randomUUID();
  (await cookies()).set(
    "jeera_github",
    JSON.stringify({ state, pid, repo, onboarding, user: ctx.user.id }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https:"),
      maxAge: 600,
      path: "/api/github",
    },
  );
  const next = new URL("https://github.com/login/oauth/authorize");
  next.search = new URLSearchParams({
    client_id: config.client,
    redirect_uri: callback(),
    state,
  }).toString();
  if (!pid) next.searchParams.set("prompt", "select_account");
  return NextResponse.redirect(next);
}
