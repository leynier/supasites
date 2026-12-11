"use server";

import { revalidatePath } from "next/cache";

import { PagesError, rollbackPage } from "@/lib/pages";
import { createClient } from "@/lib/supabase/server";

export type RestoreVersionResult =
  | { ok: true; version: number }
  | { ok: false; error: string };

const SLUG_RE = /^[a-z0-9]{8}$/;

const PAGES_ERRORS: Record<PagesError["code"], string> = {
  not_found: "That version does not exist.",
  forbidden: "Only the page owner can restore versions.",
  unauthenticated: "Your session expired. Sign in again.",
  invalid: "That version cannot be restored.",
  conflict: "The page changed meanwhile. Reload and try again.",
  internal: "Could not restore this version. Try again.",
};

/** Publishes the content of `version` as a new version of the caller's page. */
export async function restoreVersionAction(
  slug: string,
  version: number,
): Promise<RestoreVersionResult> {
  // Server actions are public endpoints: never trust the arguments.
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    return { ok: false, error: "That page does not exist." };
  }
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: "Choose a valid version." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    return { ok: false, error: "Sign in to restore a version." };
  }

  try {
    const result = await rollbackPage(supabase, slug, version);
    revalidatePath(`/p/${slug}`);
    revalidatePath("/dashboard");
    return { ok: true, version: result.version };
  } catch (err) {
    if (err instanceof PagesError) {
      if (err.code === "internal") {
        console.error("[viewer] restoreVersion failed", err.code, err.message);
      }
      return { ok: false, error: PAGES_ERRORS[err.code] ?? PAGES_ERRORS.internal };
    }
    console.error("[viewer] restoreVersion failed", err);
    return { ok: false, error: PAGES_ERRORS.internal };
  }
}
