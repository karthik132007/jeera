# GitHub App setup

1. Register a GitHub App owned by your GitHub organization or an administrator. Set its homepage to JEERA’s deployed origin.
2. Set the user authorization callback to `https://YOUR_DOMAIN/api/github/callback`. You can leave the setup URL blank and manage installation from GitHub. JEERA uses an explicit authorization step after installation to verify repository access.
3. Enable webhooks at `https://YOUR_DOMAIN/api/github/webhook`. Set a randomly generated secret and supply the same value as `GITHUB_WEBHOOK_SECRET`.
4. Grant read access to **Metadata** (mandatory), **Contents**, **Issues**, **Pull requests**, **Commit statuses**, **Merge queues**, and **Codespaces metadata**. Grant the **Profile** account permission. Subscribe to **Push**, **Issues**, **Issue comment**, **Pull request**, **Pull request review**, **Status**, and **Merge group** events. For an existing installation, accept the updated Contents permission in GitHub.
5. Generate a GitHub App private key and download the `.pem` file. Set `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, and `GITHUB_WEBHOOK_SECRET`. The private key must be the actual PEM contents (`-----BEGIN RSA PRIVATE KEY-----`), either multiline or with escaped newlines. Setting `GITHUB_APP_PRIVATE_KEY` to a key fingerprint will not work.
6. From the app’s page on GitHub, install it on the selected repositories. In JEERA, sign in as a team lead or mentor, open the project’s **GitHub** tab, enter `owner/repository`, and choose **Link repository**. Use a GitHub account with admin access to the repository.
7. Apply the Supabase migrations before deploying. With OAuth and the Supabase service role configured, new accounts connect GitHub during onboarding. Existing accounts can connect from **Profile settings**. JEERA discards the user token after authorization. Optionally set `GITHUB_PUBLIC_API_TOKEN` to a server-side token with public-only access for higher profile and commit search rate limits.

Send a commit or pull request containing a project issue key such as `JEA-42` in a branch name, title, or commit message. The GitHub tab shows recent commits from linked default branches and records new activity from GitHub webhooks. View delivery results in the App’s **Advanced → Recent deliveries**. Redelivery is safe. Profile commit maps combine public default-branch commits from GitHub search with pushes recorded for linked projects the viewer can access.

Callback URL: `https://YOUR_DOMAIN/api/github/callback` · Webhook URL: `https://YOUR_DOMAIN/api/github/webhook`

Deployment note: in Vercel, set `APP_URL` to the production origin (for example `https://jeera.vercel.app`), then register that exact origin’s callback and webhook URLs in GitHub App settings. If `APP_URL` is omitted on Vercel, JEERA falls back to `VERCEL_PROJECT_PRODUCTION_URL`.

[GitHub App user authorization](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) · [GitHub App JWT authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app)
