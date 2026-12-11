import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { CodeBlock, InlineCode } from "./code-block";

function UiLabel({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>;
}

function Steps({ children }: { children: React.ReactNode }) {
  return (
    <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-foreground">
      {children}
    </ol>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm leading-relaxed text-muted-foreground">{children}</p>
  );
}

export function ConnectTabs({ mcpUrl }: { mcpUrl: string }) {
  const cursorConfig = JSON.stringify(
    { mcpServers: { supasites: { url: mcpUrl } } },
    null,
    2,
  );

  return (
    <Tabs defaultValue="claude-code" className="w-full">
      <TabsList className="h-auto w-full flex-wrap justify-start">
        <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
        <TabsTrigger value="codex">Codex</TabsTrigger>
        <TabsTrigger value="cursor">Cursor</TabsTrigger>
        <TabsTrigger value="chatgpt">ChatGPT</TabsTrigger>
        <TabsTrigger value="claude">Claude.ai</TabsTrigger>
      </TabsList>

      <TabsContent value="claude-code">
        <Card>
          <CardHeader>
            <CardTitle>Claude Code</CardTitle>
            <CardDescription>Run this in your terminal.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <CodeBlock
              code={`claude mcp add --transport http supasites ${mcpUrl}`}
              copyLabel="Copy Claude Code command"
              wrap
            />
            <Hint>
              Then start <InlineCode>claude</InlineCode>, run{" "}
              <InlineCode>/mcp</InlineCode>, pick{" "}
              <UiLabel>supasites</UiLabel> and authenticate with GitHub.
            </Hint>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="codex">
        <Card>
          <CardHeader>
            <CardTitle>Codex</CardTitle>
            <CardDescription>Run this in your terminal.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <CodeBlock
              code={`codex mcp add supasites --url ${mcpUrl}`}
              copyLabel="Copy Codex command"
              wrap
            />
            <Hint>
              Codex opens your browser to sign in with GitHub. If it does not,
              run <InlineCode>codex mcp login supasites</InlineCode>.
            </Hint>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="cursor">
        <Card>
          <CardHeader>
            <CardTitle>Cursor</CardTitle>
            <CardDescription>
              Add this to <InlineCode>.cursor/mcp.json</InlineCode> in your
              project, or to <InlineCode>~/.cursor/mcp.json</InlineCode> for
              every project.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <CodeBlock code={cursorConfig} copyLabel="Copy Cursor config" />
            <Hint>
              Cursor then asks you to sign in to SupaSites with GitHub.
            </Hint>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="chatgpt">
        <Card>
          <CardHeader>
            <CardTitle>ChatGPT</CardTitle>
            <CardDescription>
              Add SupaSites as a custom connector.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Steps>
              <li>
                Open <UiLabel>Settings → Apps &amp; Connectors</UiLabel>, then{" "}
                <UiLabel>Advanced settings</UiLabel>, and turn on{" "}
                <UiLabel>Developer mode</UiLabel>.
              </li>
              <li>
                Back in <UiLabel>Apps &amp; Connectors</UiLabel>, click{" "}
                <UiLabel>Create</UiLabel> to add a new connector.
              </li>
              <li>
                <div className="flex flex-col gap-2">
                  <span>
                    Name it <UiLabel>SupaSites</UiLabel> and set the{" "}
                    <UiLabel>MCP server URL</UiLabel> to:
                  </span>
                  <CodeBlock code={mcpUrl} copyLabel="Copy MCP URL" wrap />
                </div>
              </li>
              <li>
                Set <UiLabel>Authentication</UiLabel> to{" "}
                <UiLabel>OAuth</UiLabel> and create the connector.
              </li>
              <li>Sign in with GitHub and approve access.</li>
            </Steps>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="claude">
        <Card>
          <CardHeader>
            <CardTitle>Claude.ai</CardTitle>
            <CardDescription>
              Add SupaSites as a custom connector.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Steps>
              <li>
                Open <UiLabel>Settings → Connectors</UiLabel> and click{" "}
                <UiLabel>Add custom connector</UiLabel>.
              </li>
              <li>
                <div className="flex flex-col gap-2">
                  <span>
                    Name it <UiLabel>SupaSites</UiLabel> and set the URL to:
                  </span>
                  <CodeBlock code={mcpUrl} copyLabel="Copy MCP URL" wrap />
                </div>
              </li>
              <li>
                Click <UiLabel>Connect</UiLabel> next to SupaSites.
              </li>
              <li>Sign in with GitHub and approve access.</li>
            </Steps>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
