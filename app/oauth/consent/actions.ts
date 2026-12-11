"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type ConsentState = { error: string | null };

export async function decideAuthorization(
  _prev: ConsentState,
  formData: FormData,
): Promise<ConsentState> {
  const authorizationId = formData.get("authorization_id");
  const decision = formData.get("decision");

  if (typeof authorizationId !== "string" || !authorizationId) {
    return { error: "Missing authorization id." };
  }
  if (decision !== "approve" && decision !== "deny") {
    return { error: "Unknown decision." };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    redirect(
      "/auth/login?next=" +
        encodeURIComponent(
          "/oauth/consent?authorization_id=" +
            encodeURIComponent(authorizationId),
        ),
    );
  }

  // Bind the authorization to the signed-in user before deciding; if it was
  // already consented, Supabase answers with the redirect URL directly.
  const details = await supabase.auth.oauth.getAuthorizationDetails(
    authorizationId,
  );
  if (details.error) {
    console.error("oauth getAuthorizationDetails failed", details.error);
    return { error: details.error.message };
  }

  let redirectUrl: string;
  if ("redirect_url" in details.data) {
    redirectUrl = details.data.redirect_url;
  } else {
    const result =
      decision === "approve"
        ? await supabase.auth.oauth.approveAuthorization(authorizationId, {
            skipBrowserRedirect: true,
          })
        : await supabase.auth.oauth.denyAuthorization(authorizationId, {
            skipBrowserRedirect: true,
          });
    if (result.error) {
      console.error(`oauth ${decision}Authorization failed`, result.error);
      return { error: result.error.message };
    }
    redirectUrl = result.data.redirect_url;
  }

  redirect(redirectUrl);
}
