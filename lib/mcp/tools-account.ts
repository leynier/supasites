import type { McpServer } from "@modelcontextprotocol/server";
import { decodeJwt } from "jose";
import { z } from "zod";
import { NOT_SIGNED_IN, errorResult, text, withUser } from "@/lib/mcp/tools-shared";

export type WhoAmI = {
  user: { id: string; userName: string; avatarUrl: string | null; email?: string };
  pageCount: number;
};

/** The `email` claim of an already verified access token, if any. */
function emailOf(token: string): string | undefined {
  try {
    const email = decodeJwt(token).email;
    return typeof email === "string" && email ? email : undefined;
  } catch {
    return undefined;
  }
}

/** Registers `whoami`: the signed-in user and how many pages they own. */
export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "whoami",
    {
      title: "Who am I",
      description:
        "Show which SupaSites account this connection is signed in as (user id, GitHub username, avatar, email) and how many pages it owns. Use it to check the connection works.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (_args, ctx) =>
      withUser(ctx, "whoami", async (supabase, { userId, token }) => {
        if (!userId) return errorResult(NOT_SIGNED_IN);

        const [profileResult, countResult] = await Promise.all([
          supabase.from("profiles").select("user_name, avatar_url").eq("id", userId).maybeSingle(),
          supabase.from("pages").select("id", { head: true, count: "exact" }).eq("owner_id", userId),
        ]);
        if (profileResult.error) {
          console.error("[mcp] whoami profile lookup failed:", profileResult.error.code, profileResult.error.message);
        }
        if (countResult.error) {
          console.error(
            "[mcp] whoami page count failed:",
            countResult.status,
            countResult.error.code,
            countResult.error.message,
          );
          if (countResult.status === 401 || /^PGRST30[13]$/.test(profileResult.error?.code ?? "")) {
            return errorResult(NOT_SIGNED_IN);
          }
          return errorResult("Could not read your account. Try again in a moment.");
        }

        const email = emailOf(token);
        const userName = profileResult.data?.user_name || email?.split("@")[0] || userId;
        const pageCount = countResult.count ?? 0;
        const result: WhoAmI = {
          user: {
            id: userId,
            userName,
            avatarUrl: profileResult.data?.avatar_url ?? null,
            ...(email ? { email } : {}),
          },
          pageCount,
        };
        return text(`Signed in as ${userName} (${pageCount} page${pageCount === 1 ? "" : "s"})`, result);
      }),
  );
}
