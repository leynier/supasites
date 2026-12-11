import { createClient } from "@/lib/supabase/server";
import { CommentNotifications } from "./comment-notifications";

/** Streams inside the header's Suspense boundary, alongside account controls. */
export async function HeaderNotifications() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return null;

  return <CommentNotifications key={userId} userId={userId} />;
}
