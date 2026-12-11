import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "../safe-next";

function errorRedirect(origin: string, message: string) {
  const params = new URLSearchParams({ error: message.slice(0, 200) });
  return NextResponse.redirect(`${origin}/auth/error?${params.toString()}`);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin: requestOrigin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  const forwardedHost = request.headers.get("x-forwarded-host");
  const origin =
    forwardedHost && process.env.NODE_ENV !== "development"
      ? `https://${forwardedHost}`
      : requestOrigin;

  // GitHub or Supabase can send the user back with an error instead of a code
  // (for example when the user cancels on GitHub).
  const providerError =
    searchParams.get("error_description") ?? searchParams.get("error");
  if (providerError) {
    console.error("Auth callback: provider error", {
      error: searchParams.get("error"),
      code: searchParams.get("error_code"),
      description: searchParams.get("error_description"),
    });
    return errorRedirect(origin, providerError);
  }

  if (!code) {
    console.error("Auth callback: missing code");
    return errorRedirect(origin, "Missing authorization code");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Auth callback: exchangeCodeForSession failed", {
      code: error.code,
      status: error.status,
      message: error.message,
    });
    return errorRedirect(origin, "Could not complete GitHub sign-in");
  }

  return NextResponse.redirect(`${origin}${next}`);
}
