import { createSign } from "node:crypto";
import { z } from "zod";
import { appUrl } from "./config";

function normalizePrivateKey(value?: string) {
  if (!value) return null;
  const key = value
    .trim()
    .replace(/^["']|["']$/g, "")
    .replaceAll("\\n", "\n");
  return key.includes("-----BEGIN") && key.includes("-----END") ? key : null;
}

export function githubOAuthConfig() {
  const { GITHUB_APP_CLIENT_ID: client, GITHUB_APP_CLIENT_SECRET: secret } =
    process.env;
  return client && secret ? { client, secret } : null;
}

export function githubIdentityConfigured() {
  return Boolean(githubOAuthConfig() && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function githubAppConfig() {
  const { GITHUB_APP_ID: id, GITHUB_APP_SLUG: slug } = process.env;
  const key = normalizePrivateKey(process.env.GITHUB_APP_PRIVATE_KEY);
  return id && slug && key ? { id, slug, key } : null;
}

export function githubConfig() {
  const oauth = githubOAuthConfig();
  const app = githubAppConfig();
  return oauth && app ? { ...oauth, ...app } : null;
}

export const callback = () => appUrl() + "/api/github/callback";

const apiHeaders = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "JEERA",
};

export async function githubApi(path: string, token: string, body?: unknown) {
  const result = await fetch("https://api.github.com" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...apiHeaders,
      Authorization: "Bearer " + token,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) throw Error("GitHub API returned " + result.status);
  return result.json() as Promise<unknown>;
}

export async function userToken(
  code: string,
  config: NonNullable<ReturnType<typeof githubOAuthConfig>>,
) {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: config.client,
      client_secret: config.secret,
      code,
      redirect_uri: callback(),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("GitHub authorization failed");
  return z.object({ access_token: z.string() }).parse(await response.json())
    .access_token;
}

export function appJwt(
  config: NonNullable<ReturnType<typeof githubAppConfig>>,
) {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const data =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({ iat: now - 60, exp: now + 540, iss: config.id });
  return (
    data +
    "." +
    createSign("RSA-SHA256").update(data).sign(config.key, "base64url")
  );
}

const githubUserSchema = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable().optional(),
  avatar_url: z.string().optional(),
  html_url: z.string().optional(),
  bio: z.string().nullable().optional(),
  public_repos: z.number().optional(),
  followers: z.number().optional(),
  following: z.number().optional(),
});

export type GitHubUserProfile = z.infer<typeof githubUserSchema>;

export type GitHubCommit = {
  id: string;
  title: string;
  url: string;
  date: string;
  repo: string;
};

async function githubPublicApi(path: string) {
  const token = process.env.GITHUB_PUBLIC_API_TOKEN;
  const response = await fetch("https://api.github.com" + path, {
    headers: {
      ...apiHeaders,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("GitHub API returned " + response.status);
  return response.json() as Promise<unknown>;
}

export async function githubUserProfile(
  username: string,
  userId: number | null,
) {
  try {
    return githubUserSchema.parse(
      await githubPublicApi(
        userId ? "/user/" + userId : "/users/" + encodeURIComponent(username),
      ),
    );
  } catch {
    return null;
  }
}

const commitSchema = z.object({
  sha: z.string(),
  html_url: z.url({ protocol: /^https$/ }),
  author: z.object({ login: z.string(), id: z.number() }).nullish(),
  commit: z.object({
    message: z.string(),
    author: z.object({ date: z.iso.datetime({ offset: true }) }).nullish(),
    committer: z.object({ date: z.iso.datetime({ offset: true }) }).nullish(),
  }),
});

function normalizeCommit(commit: z.infer<typeof commitSchema>, repo: string) {
  const date = commit.commit.author?.date ?? commit.commit.committer?.date;
  if (!date) return null;
  return {
    id: commit.sha,
    title:
      commit.commit.message.split("\n")[0] ||
      "Commit " + commit.sha.slice(0, 7),
    url: commit.html_url,
    date: new Date(date).toISOString(),
    repo,
  };
}

const searchResultSchema = z.object({
  incomplete_results: z.boolean(),
  items: z.array(z.unknown()),
});
const publicCommitSchema = commitSchema.extend({
  repository: z.object({ full_name: z.string(), private: z.literal(false) }),
});

export async function githubPublicCommits(
  username: string,
  userId: number | null,
) {
  const commits: GitHubCommit[] = [];
  let incomplete = false;
  const since = new Date(Date.now() - 13 * 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  try {
    for (let page = 1; page <= 3; page++) {
      const query = new URLSearchParams({
        q: "author:" + username + " author-date:>=" + since + " is:public",
        sort: "author-date",
        order: "desc",
        per_page: "100",
        page: String(page),
      });
      const result = searchResultSchema.parse(
        await githubPublicApi("/search/commits?" + query),
      );
      incomplete ||= result.incomplete_results;
      for (const item of result.items) {
        const { data: commit } = publicCommitSchema.safeParse(item);
        if (!commit || (userId !== null && commit.author?.id !== userId))
          continue;
        const normalized = normalizeCommit(commit, commit.repository.full_name);
        if (normalized) commits.push(normalized);
      }
      if (result.items.length < 100) return { commits, incomplete };
    }
  } catch {
    return { commits, incomplete: true };
  }
  return { commits, incomplete: true };
}

export async function githubRepositoryCommits(
  repo: { id: number; installation_id: number; full_name: string },
  config: NonNullable<ReturnType<typeof githubAppConfig>>,
) {
  const { token } = z.object({ token: z.string() }).parse(
    await githubApi(
      "/app/installations/" + repo.installation_id + "/access_tokens",
      appJwt(config),
      {
        repository_ids: [repo.id],
        permissions: { contents: "read" },
      },
    ),
  );
  const path = repo.full_name.split("/").map(encodeURIComponent).join("/");
  const result = z
    .array(z.unknown())
    .parse(await githubApi("/repos/" + path + "/commits?per_page=15", token));
  return result.flatMap((item) => {
    const { data: commit } = commitSchema.safeParse(item);
    const normalized = commit && normalizeCommit(commit, repo.full_name);
    return normalized
      ? [{ ...normalized, actor: commit.author?.login ?? null }]
      : [];
  });
}
