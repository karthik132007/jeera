import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
  githubPublicCommits,
  githubRepositoryCommits,
  githubUserProfile,
} from "../lib/github";

const result = {
  sha: "abcdef",
  html_url: "https://github.com/team/project/commit/abcdef",
  author: { login: "renamed", id: 7 },
  commit: {
    message: "Fix profile history\nMore detail",
    author: { date: "2026-12-14T10:00:00+05:30" },
  },
  repository: { full_name: "team/project", private: false },
};

test("loads the current profile by ID and matches only its public commits", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string) => {
      const url = new URL(input);
      if (url.pathname === "/user/7")
        return Response.json({ id: 7, login: "renamed", name: "A Developer" });
      assert.equal(url.pathname, "/search/commits");
      assert.match(
        url.searchParams.get("q") ?? "",
        /^author:renamed author-date:>=\d{4}-\d{2}-\d{2} is:public$/,
      );
      return Response.json({
        incomplete_results: false,
        items: [
          result,
          {
            ...result,
            sha: "private",
            repository: { ...result.repository, private: true },
          },
          {
            ...result,
            sha: "recycled-login",
            author: { login: "renamed", id: 12 },
          },
          {},
        ],
      });
    },
  );
  const profile = await githubUserProfile("old-login", 7);
  assert.equal(profile?.login, "renamed");
  assert.deepEqual(await githubPublicCommits(profile!.login, 7), {
    commits: [
      {
        id: "abcdef",
        title: "Fix profile history",
        url: result.html_url,
        date: "2026-12-14T04:30:00.000Z",
        repo: "team/project",
      },
    ],
    incomplete: false,
  });
  assert.equal(fetch.mock.callCount(), 2);
});

test("distinguishes a GitHub rate limit from an empty commit history", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 429 }),
  );
  assert.deepEqual(await githubPublicCommits("renamed", 7), {
    commits: [],
    incomplete: true,
  });
});

test("reads linked repository commits with a repository-scoped token", async (t) => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string, init: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === "/app/installations/24/access_tokens") {
        assert.equal(init.method, "POST");
        assert.deepEqual(JSON.parse(String(init.body)), {
          repository_ids: [8],
          permissions: { contents: "read" },
        });
        return Response.json({ token: "installation-token" });
      }
      assert.equal(url.pathname, "/repos/team/project/commits");
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Bearer installation-token",
      );
      return Response.json([result]);
    },
  );
  const entries = await githubRepositoryCommits(
    { id: 8, installation_id: 24, full_name: "team/project" },
    {
      id: "17",
      slug: "jeera",
      key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    },
  );
  assert.equal(entries[0]?.id, result.sha);
  assert.equal(entries[0]?.actor, result.author.login);
});
