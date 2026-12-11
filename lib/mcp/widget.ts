import type { McpServer } from "@modelcontextprotocol/server";
import { RESOURCE_MIME_TYPE, registerAppResource } from "@modelcontextprotocol/ext-apps/server";
import { widgetHtml } from "./widget-html";

/** Bump the version suffix whenever the widget HTML changes (hosts cache by URI). */
export const WIDGET_URI = "ui://supasites/card-v4.html";

const DESCRIPTION =
  "SupaSites card: shows a published page (title, visibility, version, comments, views, live preview, newest open comments with Resolve, related pages, expiry) or a searchable grid of pages, with Open and Copy link actions.";

/** Registers the card widget resource on `server`. `origin` is the app origin (no trailing slash), used in the CSP and links. */
export function registerWidget(server: McpServer, origin: string): void {
  const ui = {
    prefersBorder: true,
    csp: {
      // unpkg serves the ext-apps App bundle; assets.claude.ai serves host fonts in Claude.
      resourceDomains: ["https://unpkg.com", "https://assets.claude.ai", origin],
      connectDomains: [origin],
      // The live preview iframes `<origin>/raw/<slug>`.
      frameDomains: [origin],
    },
    permissions: { clipboardWrite: {} },
  };

  registerAppResource(
    server,
    "SupaSites page card",
    WIDGET_URI,
    { description: DESCRIPTION, mimeType: RESOURCE_MIME_TYPE, _meta: { ui } },
    async () => ({
      contents: [
        {
          uri: WIDGET_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: widgetHtml(origin),
          _meta: { ui },
        },
      ],
    }),
  );
}
