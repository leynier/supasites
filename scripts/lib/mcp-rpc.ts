/**
 * Minimal MCP Streamable HTTP client over raw fetch, used to check the wire protocol itself
 * (the SDK conformance script covers the official client).
 */

export const WAVE1_TOOLS = ["publish_page", "list_pages", "get_page", "set_visibility", "delete_page", "list_comments"] as const;

export const WAVE2_TOOLS = [
  "list_versions",
  "rollback_page",
  "search_pages",
  "list_open_feedback",
  "reply_to_comment",
  "resolve_comment",
] as const;

export const WAVE3_TOOLS = ["whoami"] as const;

export const WAVE4_TOOLS = ["related_pages"] as const;

/** The card widget resource the app tools point at (bumped whenever the widget changes). */
export const WIDGET_URI = "ui://supasites/card-v4.html";

/** The protocol version the raw client offers in `initialize`. */
export const CLIENT_PROTOCOL_VERSION = "2025-06-18";

export type JsonRpcMessage = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method?: string;
  params?: unknown;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
};

export type ToolCallResult = {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
};

export type ToolInfo = { name: string; _meta?: Record<string, unknown>; [key: string]: unknown };

/** Reads an SSE body until the JSON-RPC response with `id` arrives, then stops reading. */
async function readSse(res: Response, id: string | number | undefined): Promise<JsonRpcMessage[]> {
  const messages: JsonRpcMessage[] = [];
  if (!res.body) return messages;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += value;
      // Events are separated by a blank line.
      let sep: RegExpExecArray | null;
      while ((sep = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, sep.index);
        buffer = buffer.slice(sep.index + sep[0].length);
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (!data) continue;
        const message = JSON.parse(data) as JsonRpcMessage;
        messages.push(message);
        if (id !== undefined && message.id === id && (message.result || message.error)) return messages;
      }
      if (done) return messages;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export class McpHttp {
  sessionId: string | undefined;
  protocolVersion: string | undefined;
  private nextId = 1;

  constructor(
    readonly endpoint: string,
    private readonly token: string,
  ) {}

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${this.token}`,
    };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    if (this.protocolVersion) headers["MCP-Protocol-Version"] = this.protocolVersion;
    return headers;
  }

  /** POSTs one JSON-RPC message; returns the HTTP status and any JSON-RPC messages in the reply. */
  async post(message: JsonRpcMessage): Promise<{ status: number; headers: Headers; messages: JsonRpcMessage[]; text?: string }> {
    const res = await fetch(this.endpoint, { method: "POST", headers: this.headers(), body: JSON.stringify(message) });
    const session = res.headers.get("mcp-session-id");
    if (session) this.sessionId = session;
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("text/event-stream")) return { status: res.status, headers: res.headers, messages: await readSse(res, message.id ?? undefined) };
    const text = await res.text();
    if (type.includes("application/json") && text) {
      const parsed = JSON.parse(text) as JsonRpcMessage | JsonRpcMessage[];
      return { status: res.status, headers: res.headers, messages: Array.isArray(parsed) ? parsed : [parsed], text };
    }
    return { status: res.status, headers: res.headers, messages: [], text };
  }

  async request<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = this.nextId++;
    const { status, messages, text } = await this.post({ jsonrpc: "2.0", id, method, params });
    const response = messages.find((m) => m.id === id);
    if (!response) throw new Error(`${method} → HTTP ${status} without a JSON-RPC response${text ? `: ${text.slice(0, 300)}` : ""}`);
    if (response.error) throw new Error(`${method} → JSON-RPC error ${response.error.code}: ${response.error.message}`);
    return response.result as T;
  }

  async notify(method: string, params: Record<string, unknown> = {}): Promise<number> {
    const { status } = await this.post({ jsonrpc: "2.0", method, params });
    return status;
  }

  /** initialize + notifications/initialized; afterwards every request carries MCP-Protocol-Version. */
  async initialize(): Promise<{ protocolVersion: string; serverInfo?: { name?: string; version?: string }; capabilities?: Record<string, unknown> }> {
    const result = await this.request<{ protocolVersion: string; serverInfo?: { name?: string; version?: string }; capabilities?: Record<string, unknown> }>(
      "initialize",
      { protocolVersion: CLIENT_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "supasites-e2e", version: "1.0.0" } },
    );
    this.protocolVersion = result.protocolVersion;
    const status = await this.notify("notifications/initialized");
    if (status !== 202 && status !== 200) throw new Error(`notifications/initialized → HTTP ${status} (expected 202)`);
    return result;
  }

  /** tools/call that throws when the tool reports `isError`. */
  async callTool(name: string, args: Record<string, unknown>): Promise<ToolCallResult> {
    const result = await this.request<ToolCallResult>("tools/call", { name, arguments: args });
    if (result.isError) throw new Error(`${name} returned isError: ${toolText(result)}`);
    return result;
  }
}

export const toolText = (result: ToolCallResult): string =>
  (result.content ?? []).map((c) => c.text ?? "").join(" ").slice(0, 300);

/** `_meta.ui.resourceUri` (MCP Apps), falling back to the legacy flat `ui/resourceUri` key. */
export function widgetUri(meta: Record<string, unknown> | undefined): string | undefined {
  const ui = meta?.ui as { resourceUri?: unknown } | undefined;
  const uri = ui?.resourceUri ?? meta?.["ui/resourceUri"];
  return typeof uri === "string" ? uri : undefined;
}
