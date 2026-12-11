import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import type { Database } from "@/lib/database.types";

export const alt = "A page shared on SupaSites";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logo = `data:image/svg+xml;base64,${await readFile(
  join(process.cwd(), "public/logo.svg"),
  "base64",
)}`;

function fitText(value: string, max: number) {
  const text = value.trim().replace(/\s+/g, " ");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

async function getPublicPreview(slug: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !/^[a-z0-9]{8}$/.test(slug)) return null;

  // Always anonymous, even when the image is requested by its signed-in owner.
  // Never reuse browser cookies or cache a title after a page becomes private.
  const supabase = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const { data: page, error } = await supabase
    .from("pages")
    .select("title, owner_id")
    .eq("slug", slug)
    .in("visibility", ["public", "unlisted"])
    .abortSignal(AbortSignal.timeout(4000))
    .maybeSingle();
  if (error) {
    console.error("[social-preview] page", error.code, error.message);
    return null;
  }
  if (!page) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("user_name")
    .eq("id", page.owner_id)
    .abortSignal(AbortSignal.timeout(4000))
    .maybeSingle();
  if (profileError) {
    console.error("[social-preview] profile", profileError.code, profileError.message);
  }
  return { title: page.title, owner: profile?.user_name?.trim() || "A SupaSites creator" };
}

export default async function PageOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const page = await getPublicPreview(slug);
  const title = page ? fitText(page.title, 130) : "Publish from any agent. Review together.";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(125deg, #121212 55%, #173b2b)",
          color: "#f5f5f5",
          fontFamily: "sans-serif",
          borderTop: "10px solid #3ECF8E",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <img src={logo} width={72} height={72} alt="" />
          <span style={{ fontSize: 38, fontWeight: 700 }}>SupaSites</span>
        </div>
        <div
          style={{
            fontSize: title.length > 75 ? 54 : 68,
            fontWeight: 700,
            lineHeight: 1.13,
            letterSpacing: -2,
            wordBreak: "break-word",
            maxHeight: 260,
            overflow: "hidden",
          }}
        >
          {title}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontSize: 27, color: "#3ECF8E" }}>
            {page ? `By ${fitText(page.owner, 64)}` : "A shared page. A live conversation."}
          </div>
          <div style={{ fontSize: 23, color: "#a1b2a9" }}>
            Publish · Comment · Improve
          </div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
