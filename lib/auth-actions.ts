"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { appUrl, configured } from "./config";
import { authErrorMessage } from "./auth-response";
import { db, service, session } from "./supabase";

export type Result = { error?: string; success?: string };
const emailSchema = z.email().max(254);
const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72);

const adminClient = () => {
  try {
    return service();
  } catch {
    return null;
  }
};

async function confirmExistingUser(
  admin: NonNullable<ReturnType<typeof adminClient>>,
  email: string,
) {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) return false;
    const found = data.users.find(
      (user) => user.email?.toLowerCase() === email.toLowerCase(),
    );
    if (found) {
      if (found.email_confirmed_at) return true;
      const { error: updateError } = await admin.auth.admin.updateUserById(
        found.id,
        { email_confirm: true },
      );
      return !updateError;
    }
    if (data.users.length < 200) return false;
  }
  return false;
}

// Accounts are usable immediately; older unverified accounts are confirmed on
// first sign-in instead of blocking the user behind an email link.
async function signInWithoutVerification(
  client: Awaited<ReturnType<typeof db>>,
  email: string,
  password: string,
) {
  const first = await client.auth.signInWithPassword({ email, password });
  if (!first.error) return first;
  const admin = adminClient();
  if (!admin || first.error.code !== "email_not_confirmed") return first;
  if (!(await confirmExistingUser(admin, email))) return first;
  return client.auth.signInWithPassword({ email, password });
}
export async function authenticate(_: Result, form: FormData): Promise<Result> {
  const mode = String(form.get("mode"));
  const portal = String(form.get("portal") ?? "student");
  if (!configured)
    return { error: "Configure Supabase before using authentication." };
  const client = await db();
  const email = emailSchema.safeParse(form.get("email"));
  const password = passwordSchema.safeParse(form.get("password"));
  if (mode === "update-password") {
    if (!password.success) return { error: password.error.issues[0].message };
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return { error: "Open the password reset link first." };
    const { error } = await client.auth.updateUser({ password: password.data });
    if (error) return { error: authErrorMessage(error) };
    redirect("/dashboard");
  }
  if (!email.success) return { error: "Enter a valid email address." };
  if (mode === "reset") {
    const { error } = await client.auth.resetPasswordForEmail(email.data, {
      redirectTo: appUrl() + "/auth/confirm?flow=recovery",
    });
    return error
      ? { error: authErrorMessage(error) }
      : {
          success: "If the account exists, a reset link will arrive by email.",
        };
  }
  if (!password.success) return { error: password.error.issues[0].message };
  if (mode === "register") {
    const name = z
      .string()
      .trim()
      .min(2)
      .max(120)
      .safeParse(form.get("full_name"));
    if (!name.success) return { error: "Enter your full name." };
    const admin = adminClient();
    if (admin) {
      const { error: createError } = await admin.auth.admin.createUser({
        email: email.data,
        password: password.data,
        email_confirm: true,
        user_metadata: { full_name: name.data },
      });
      if (createError) {
        if (!/already|exists/i.test(createError.message))
          return { error: authErrorMessage(createError) };
        const { error: existingLogin } = await signInWithoutVerification(
          client,
          email.data,
          password.data,
        );
        if (existingLogin && existingLogin.code !== "invalid_credentials")
          return { error: authErrorMessage(existingLogin) };
        if (existingLogin)
          return {
            error:
              "An account with this email already exists. Sign in instead.",
          };
        redirect("/dashboard");
      }
      const { error: loginError } = await signInWithoutVerification(
        client,
        email.data,
        password.data,
      );
      if (loginError) return { error: authErrorMessage(loginError) };
      redirect("/dashboard");
    }
    const { data, error } = await client.auth.signUp({
      email: email.data,
      password: password.data,
      options: { data: { full_name: name.data } },
    });
    if (error) return { error: authErrorMessage(error) };
    if (data.session) redirect("/dashboard");
    return {
      error:
        "Account created but sign-in requires server credentials. Set SUPABASE_SERVICE_ROLE_KEY on the server.",
    };
  }
  const { data: auth, error } = await signInWithoutVerification(
    client,
    email.data,
    password.data,
  );
  if (error) return { error: authErrorMessage(error) };
  if (!auth.user) return { error: "Unable to sign in. Try again." };
  if (portal === "mentor") {
    const { data: membership } = await client
      .from("workspace_members")
      .select("role")
      .eq("user_id", auth.user.id)
      .eq("active", true)
      .limit(1)
      .maybeSingle();
    if (!membership || membership.role === "student") {
      await client.auth.signOut();
      return { error: "This account does not have mentor access." };
    }
    redirect("/mentor");
  }
  redirect("/dashboard");
}
export async function signOut() {
  if (configured) await (await db()).auth.signOut();
  redirect("/login");
}

export async function disconnectGitHub(githubUserId: number) {
  const user = await session();
  if (!user) redirect("/login");
  if (!z.int().positive().safeParse(githubUserId).success)
    redirect("/profile?github=disconnect-failed");

  const admin = adminClient();
  if (!admin) redirect("/profile?github=disconnect-failed");
  const { data, error } = await admin
    .from("profiles")
    .update({
      github_user_id: null,
      github_username: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .eq("github_user_id", githubUserId)
    .select("id")
    .maybeSingle();

  if (error || !data) redirect("/profile?github=disconnect-failed");
  revalidatePath("/profile");
  redirect("/profile?github=disconnected");
}
