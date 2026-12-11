import type { Supabase } from "./types";

/** Why a page changed: a new version, a rollback, or an agent reply or resolve on its comments. */
export type PageUpdateReason = "publish" | "rollback" | "feedback";

/** Payload of the `page-updated` Broadcast event on the public channel `page:<slug>`. */
export type PageUpdatedPayload = { version: number; reason: PageUpdateReason };

export const PAGE_UPDATED_EVENT = "page-updated";
const BROADCAST_TIMEOUT_MS = 3000;

/** The public Realtime channel viewers of a page listen on. */
export const pageChannelTopic = (slug: string) => `page:${slug}`;

/**
 * Tells viewers of `page:<slug>` that the page changed, through the Realtime Broadcast REST endpoint
 * (`channel.httpSend`), without subscribing. Never throws: a failure is logged and the caller goes on.
 */
export async function broadcastPageUpdated(
  supabase: Supabase,
  slug: string,
  version: number,
  reason: PageUpdateReason,
): Promise<void> {
  const topic = pageChannelTopic(slug);
  // supabase.channel() returns an existing channel with the same topic (e.g. a browser client already
  // listening); reuse it and leave it alone, otherwise remove the one created here so clients don't leak.
  const existing = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
  const channel = existing ?? supabase.channel(topic);
  try {
    const payload: PageUpdatedPayload = { version, reason };
    const result = await channel.httpSend(PAGE_UPDATED_EVENT, payload, { timeout: BROADCAST_TIMEOUT_MS });
    if (!result.success) {
      console.error(`[pages] broadcast ${PAGE_UPDATED_EVENT} on ${topic} failed: ${result.status} ${result.error}`);
    }
  } catch (error) {
    console.error(`[pages] broadcast ${PAGE_UPDATED_EVENT} on ${topic} failed:`, error instanceof Error ? error.message : error);
  } finally {
    if (!existing) {
      await supabase.removeChannel(channel).catch((error: unknown) => {
        console.error(`[pages] remove channel ${topic} failed:`, error instanceof Error ? error.message : error);
      });
    }
  }
}
