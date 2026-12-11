import Link from "next/link";

import { formatAbsolute, formatRelative } from "@/components/dashboard/format";
import { RevokeGrantButton } from "@/components/dashboard/revoke-grant-button";
import type { ConnectedApp } from "@/components/dashboard/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

function initials(name: string) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "?";
}

function hostOf(uri: string) {
  if (!uri) return "";
  try {
    return new URL(uri).host;
  } catch {
    return "";
  }
}

export function ConnectedApps({
  apps,
  now,
}: {
  apps: ConnectedApp[];
  now: number;
}) {
  return (
    <section aria-labelledby="connected-apps" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="connected-apps" className="text-lg font-semibold">
          Connected apps
        </h2>
        <p className="text-sm text-muted-foreground">
          Agents you authorized to publish and manage pages for you.
        </p>
      </div>

      {apps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No connected apps yet.{" "}
          <Link
            href="/connect"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Connect an agent
          </Link>{" "}
          to publish pages from your editor or chat.
        </p>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y">
              {apps.map((app) => (
                <li
                  key={app.clientId}
                  className="flex flex-wrap items-center gap-3 p-4"
                >
                  <Avatar className="size-9 rounded-md">
                    {app.logoUri ? (
                      <AvatarImage src={app.logoUri} alt="" />
                    ) : null}
                    <AvatarFallback className="rounded-md text-xs font-medium">
                      {initials(app.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="break-words text-sm font-medium">
                      {app.name}
                      {hostOf(app.uri) ? (
                        <span className="ml-2 font-normal text-muted-foreground">
                          {hostOf(app.uri)}
                        </span>
                      ) : null}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {app.scopes.map((scope) => (
                        <Badge
                          key={scope}
                          variant="outline"
                          className="font-mono font-normal"
                        >
                          {scope}
                        </Badge>
                      ))}
                      {app.grantedAt ? (
                        <span>
                          Authorized{" "}
                          <time
                            dateTime={app.grantedAt}
                            title={formatAbsolute(app.grantedAt)}
                          >
                            {formatRelative(app.grantedAt, now)}
                          </time>
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <RevokeGrantButton clientId={app.clientId} name={app.name} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
