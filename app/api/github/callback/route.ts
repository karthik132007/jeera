import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { workspace, service } from "@/lib/supabase";
import {
  appJwt,
  githubApi,
  githubAppConfig,
  githubOAuthConfig,
  userToken,
} from "@/lib/github";
import { appUrl } from "@/lib/config";
export async function GET(request: Request) {
  const ctx = await workspace();
  const oauth = githubOAuthConfig();
  const jar = await cookies();
  const cookie = jar.get("jeera_github");
  jar.set("jeera_github", "", { path: "/api/github", maxAge: 0 });
  const search = new URL(request.url).searchParams;
  let target = "/profile";
  let failure = "failed";
  try {
    const saved = z
      .object({
        state: z.string(),
        pid: z.uuid().nullable(),
        repo: z.string().nullable(),
        onboarding: z.boolean().default(false),
        user: z.uuid(),
      })
      .parse(JSON.parse(cookie?.value || "null"));
    if (saved.pid) target = "/projects/" + saved.pid + "/github";
    else if (saved.onboarding) target = "/onboarding";
    if (
      !ctx ||
      !oauth ||
      saved.state !== search.get("state") ||
      saved.user !== ctx.user.id
    )
      throw Error("Invalid authorization session");
    if (search.get("error") === "access_denied") {
      failure = "denied";
      throw Error("GitHub authorization declined");
    }
    const code = search.get("code");
    if (!code) throw Error("GitHub authorization code missing");
    const token = await userToken(code, oauth);
    if (saved.pid && saved.repo) {
      const app = githubAppConfig();
      if (!app) throw Error("GitHub App installation credentials required");
      const permitted = await ctx.client.rpc("manages_project", {
        p: saved.pid,
      });
      if (!permitted.data) throw Error("Project lead access required");
      const path = "/repos/" + saved.repo;
      failure = "repository-access";
      const repo = z
        .object({
          id: z.number(),
          full_name: z.string(),
          html_url: z.url(),
          default_branch: z.string(),
          private: z.boolean(),
          permissions: z.object({ admin: z.boolean() }).optional(),
        })
        .parse(await githubApi(path, token));
      if (!repo.permissions?.admin)
        throw Error("Repository admin access required to link a project");
      failure = "app-access";
      const installation = z
        .object({
          id: z.number(),
          account: z.object({ login: z.string() }),
          suspended_at: z.string().nullable(),
        })
        .parse(await githubApi(path + "/installation", appJwt(app)));
      if (installation.suspended_at)
        throw Error("GitHub installation is suspended");
      failure = "failed";
      const { error } = await service().rpc("link_github_repo", {
        p: saved.pid,
        installation: {
          id: installation.id,
          account: installation.account.login,
        },
        repo,
      });
      if (error) {
        if (error.message.includes("already linked"))
          failure = "already-linked";
        throw Error(error.message);
      }
    } else {
      const identity = z
        .object({ id: z.number(), login: z.string() })
        .parse(await githubApi("/user", token));
      const { error } = await service()
        .from("profiles")
        .update({
          github_username: identity.login,
          github_user_id: identity.id,
          github_onboarding_complete: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ctx.user.id)
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") failure = "account-linked";
        throw Error(error.message);
      }
      if (saved.onboarding) target = ctx.mentor ? "/mentor" : "/dashboard";
    }
    return NextResponse.redirect(
      new URL(target + "?github=connected", appUrl()),
    );
  } catch {
    return NextResponse.redirect(
      new URL(target + "?github=" + failure, appUrl()),
    );
  }
}
