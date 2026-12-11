"use server";

import { revalidatePath } from "next/cache";

import { expiresAtFrom } from "@/lib/pages/expiry";
import { isSlug } from "@/lib/pages/shared";
import { createClient } from "@/lib/supabase/server";

import { expiryOption } from "./expiry-options";

type Result = { ok: true; expiresAt: string | null } | { ok: false; error: string };

export async function setExpiryAction(slug: string, value: string): Promise<Result> {
  if (!isSlug(slug)) return { ok: false, error: "That page does not exist." };
  const option = expiryOption(value);
  if (!option) return { ok: false, error: "Choose an expiry from the list." };

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;
  if (authError || !userId) {
    return { ok: false, error: "Your session expired. Sign in again." };
  }

  const { data, error } = await supabase
    .from("pages")
    .update({ expires_at: expiresAtFrom(option.days) })
    .eq("slug", slug)
    .eq("owner_id", userId)
    .select("expires_at")
    .maybeSingle();

  if (error) {
    console.error("[share] setExpiry failed", error.code, error.message);
    return { ok: false, error: "Could not change expiry. Try again." };
  }
  if (!data) return { ok: false, error: "You can only change expiry on your own pages." };

  revalidatePath("/dashboard");
  revalidatePath(`/p/${slug}`);
  return { ok: true, expiresAt: data.expires_at };
}
