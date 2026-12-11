// STUB written by the orchestrator so the MCP server compiles before the widget lands.
// The widget subagent replaces the body of registerWidget; it must keep these exports and signatures.
import type { McpServer } from "@modelcontextprotocol/server";

/** Bump the version suffix whenever the widget HTML changes (hosts cache by URI). */
export const WIDGET_URI = "ui://supasites/card-v1.html";

/** Registers the card widget resource on `server`. `origin` is the app origin (no trailing slash), used in the CSP and links. */
export function registerWidget(server: McpServer, origin: string): void {
  void server;
  void origin;
}
