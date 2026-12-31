import type { AuthError } from "@supabase/supabase-js";

// Inspect the status before Supabase tries to parse an HTML error page as
// JSON. The resulting AuthUnknownError would lose the HTTP status.
export const supabaseFetch: typeof fetch = async (input, init) => {
  if (
    typeof input !== "string" ||
    !input.endsWith("/auth/v1/token?grant_type=password") ||
    init?.method !== "POST"
  ) {
    return fetch(input, init);
  }

  const requestHeaders = new Headers(init.headers);
  requestHeaders.set("Accept", "application/json");
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(input, {
      ...init,
      headers: requestHeaders,
      redirect: "manual",
    });
    const { status, headers } = response;
    const html = headers
      .get("content-type")
      ?.toLowerCase()
      .includes("text/html");
    const gatewayError = [502, 503, 504, 520, 521, 522, 523, 524].includes(
      status,
    );
    const redirect = status >= 300 && status < 400;
    if (!html && !gatewayError && !redirect) return response;

    console.warn("Unexpected Supabase password response", {
      status,
      attempt,
      requestId: headers.get("sb-request-id"),
      ray: headers.get("cf-ray"),
    });
    await response.body?.cancel();
    // Only replay the SDK's JSON password request, never a rejection,
    // rate limit, redirect, refresh token, or account change.
    if (
      attempt === 1 &&
      (gatewayError || (html && (response.ok || status === 500))) &&
      !headers.has("retry-after") &&
      typeof init.body === "string"
    ) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      continue;
    }
    return Response.json(
      { msg: "Unexpected authentication response" },
      { status: status >= 400 ? status : 502 },
    );
  }
};

export function authErrorMessage(error: AuthError): string {
  if (error.code === "over_email_send_rate_limit")
    return "Please wait before requesting another email.";
  if (error.status === 429 || error.code === "over_request_rate_limit")
    return "Too many attempts. Wait a few minutes and try again.";
  switch (error.code) {
    case "invalid_credentials":
      return "Incorrect email or password. Please try again.";
    case "email_not_confirmed":
      return "We couldn't confirm your email. Please contact a mentor.";
    case "user_banned":
      return "This account is suspended. Contact a mentor.";
    case "weak_password":
      return "Choose a stronger password.";
    case "same_password":
      return "Choose a different password from your current one.";
    case "email_exists":
    case "user_already_exists":
      return "An account with this email already exists. Sign in instead.";
    case "email_address_invalid":
      return "Enter a valid email address.";
    default:
      return "We couldn't complete your request. Please try again in a minute.";
  }
}
