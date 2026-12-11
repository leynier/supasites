// POST { text } -> { embedding: number[] } (384 numbers, gte-small, mean pooled and normalized).
// JWT verification is on: callers pass the user's access token.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MAX_CHARS = 8000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// One inference session per worker, reused across requests.
const session = new Supabase.ai.Session("gte-small");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const text =
    body && typeof body === "object" && "text" in body
      ? (body as { text: unknown }).text
      : undefined;
  if (typeof text !== "string" || text.trim().length === 0) {
    return json({ error: "Missing or empty text" }, 400);
  }

  try {
    const output = await session.run(text.slice(0, MAX_CHARS), {
      mean_pool: true,
      normalize: true,
    });
    const embedding = Array.from(output as ArrayLike<number>);
    return json({ embedding });
  } catch (error) {
    console.error("embed failed", error);
    return json({ error: "Embedding failed" }, 500);
  }
});
