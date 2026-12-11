"use server";

import { revalidatePath } from "next/cache";

import {
  isVisibility,
  readDashboardMode,
  readDashboardQuery,
  type ActionResult,
} from "@/components/dashboard/types";
import { searchPages } from "@/lib/pages";
import { createClient } from "@/lib/supabase/server";

import {
  getDashboardSession,
  ownPages,
  toDashboardPage,
  type PagesResult,
} from "./page-data";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type DbError = { code?: string; message: string };

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const CLIENT_ID_RE = /^[A-Za-z0-9._:-]{1,255}$/;

async function getUserId(supabase: SupabaseServerClient) {
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return data.claims.sub;
}

function fail(error: string): ActionResult {
  return { ok: false, error };
}

function dbFailure(
  action: string,
  error: DbError,
  fallback: string,
): ActionResult {
  console.error(`[dashboard] ${action} failed`, error.code, error.message);
  if (error.code === "42501") {
    return fail("You can only change your own pages.");
  }
  return fail(fallback);
}

export async function searchDashboardPages(
  rawQuery: unknown,
  rawMode: unknown,
): Promise<PagesResult> {
  const { supabase, userId } = await getDashboardSession();
  if (!userId) return { ok: false, reason: "search" };

  const query = readDashboardQuery(rawQuery);
  if (!query) return { ok: true, pages: [] };

  try {
    const hits = await searchPages(supabase, query, {
      mode: readDashboardMode(rawMode),
      limit: 50,
    });
    if (hits.length === 0) return { ok: true, pages: [] };

    // The shared search also finds public pages. Dashboard cards are only
    // for pages the caller can manage, and need the latest counts and expiry.
    const { data: rows, error } = await ownPages(supabase, userId).in(
      "id",
      hits.map((hit) => hit.id),
    );
    if (error) {
      console.error("[dashboard] search rows failed", error.code, error.message);
      return { ok: false, reason: "search" };
    }

    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      ok: true,
      pages: hits.flatMap((hit) => {
        const row = byId.get(hit.id);
        return row ? [toDashboardPage(row, hit.snippet)] : [];
      }),
    };
  } catch (error) {
    console.error("[dashboard] search failed", error);
    return { ok: false, reason: "search" };
  }
}

export async function setVisibilityAction(
  slug: string,
  visibility: string,
): Promise<ActionResult> {
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    return fail("That page does not exist.");
  }
  if (!isVisibility(visibility)) {
    return fail("Choose public, unlisted or private.");
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return fail("Your session expired. Sign in again.");

  // Only visibility changes: updated_at tracks content, not settings.
  const { data, error } = await supabase
    .from("pages")
    .update({ visibility })
    .eq("slug", slug)
    .eq("owner_id", userId)
    .select("id");

  if (error) {
    return dbFailure("setVisibility", error, "Could not change visibility.");
  }
  if (!data || data.length === 0) return fail("That page does not exist.");

  revalidatePath("/dashboard");
  revalidatePath(`/p/${slug}`);
  return { ok: true };
}

export async function deletePageAction(slug: string): Promise<ActionResult> {
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    return fail("That page does not exist.");
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return fail("Your session expired. Sign in again.");

  const { data: page, error: lookupError } = await supabase
    .from("pages")
    .select("id, owner_id")
    .eq("slug", slug)
    .eq("owner_id", userId)
    .maybeSingle<{ id: string; owner_id: string }>();

  if (lookupError) {
    return dbFailure(
      "deletePage lookup",
      lookupError,
      "Could not delete the page.",
    );
  }
  if (!page) return fail("That page does not exist.");

  // Remove the stored versions first: storage policies check the page row.
  const folder = `${page.owner_id}/${page.id}`;
  const bucket = supabase.storage.from("pages");
  const { data: files, error: listError } = await bucket.list(folder, {
    limit: 1000,
  });
  if (listError) {
    console.error(
      "[dashboard] deletePage storage list failed",
      listError.message,
    );
  } else if (files && files.length > 0) {
    const { error: removeError } = await bucket.remove(
      files.map((file) => `${folder}/${file.name}`),
    );
    if (removeError) {
      console.error(
        "[dashboard] deletePage storage remove failed",
        removeError.message,
      );
    }
  }

  const { error: deleteError } = await supabase
    .from("pages")
    .delete()
    .eq("id", page.id)
    .eq("owner_id", userId);

  if (deleteError) {
    return dbFailure("deletePage", deleteError, "Could not delete the page.");
  }

  revalidatePath("/dashboard");
  return { ok: true };
}

export async function revokeGrantAction(
  clientId: string,
): Promise<ActionResult> {
  if (typeof clientId !== "string" || !CLIENT_ID_RE.test(clientId)) {
    return fail("That app is not connected.");
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return fail("Your session expired. Sign in again.");

  const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
  if (error) {
    console.error(
      "[dashboard] revokeGrant failed",
      error.status,
      error.code,
      error.message,
    );
    return fail("Could not revoke access. Try again.");
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
