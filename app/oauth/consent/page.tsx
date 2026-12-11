import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/server";
import { ConsentButtons } from "./consent-buttons";

export const metadata: Metadata = {
  title: "Authorize app · SupaSites",
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SCOPE_DESCRIPTIONS: Record<string, string> = {
  openid: "Know who you are",
  email: "See your email address",
  profile: "See your profile",
  offline_access: "Stay connected without asking again",
};

export default function ConsentPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] items-center justify-center p-4">
      <Suspense fallback={<ConsentSkeleton />}>
        <Consent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Brand() {
  return (
    <span className="text-sm font-semibold tracking-tight text-muted-foreground">
      SupaSites
    </span>
  );
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <Brand />
        <CardTitle>{title}</CardTitle>
        <CardDescription className="break-words">{message}</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Go back to the app that sent you here and start the connection again.
      </CardContent>
    </Card>
  );
}

function ConsentSkeleton() {
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="gap-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-7 w-3/4" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-20 w-full" />
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Skeleton className="h-9 w-20" />
        <Skeleton className="h-9 w-24" />
      </CardFooter>
    </Card>
  );
}

function RedirectTarget({ uri }: { uri: string }) {
  let host = "";
  try {
    host = new URL(uri).host;
  } catch {
    host = "";
  }
  if (!host || !uri.includes(host)) {
    return <span className="break-all font-mono text-xs">{uri}</span>;
  }
  const [before, ...rest] = uri.split(host);
  return (
    <span className="break-all font-mono text-xs text-muted-foreground">
      {before}
      <strong className="text-foreground">{host}</strong>
      {rest.join(host)}
    </span>
  );
}

async function Consent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = params.authorization_id;
  const authorizationId = Array.isArray(raw) ? raw[0] : raw;

  if (!authorizationId) {
    return (
      <ErrorCard
        title="Missing authorization request"
        message="This page needs an authorization_id. It is opened by an app asking to connect to your SupaSites account."
      />
    );
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims?.sub) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (Array.isArray(value)) value.forEach((v) => query.append(key, v));
      else if (value !== undefined) query.append(key, value);
    }
    redirect(
      "/auth/login?next=" +
        encodeURIComponent(`/oauth/consent?${query.toString()}`),
    );
  }

  // Always call this before approving or denying: it binds the
  // authorization to the signed-in user.
  const { data, error } =
    await supabase.auth.oauth.getAuthorizationDetails(authorizationId);

  if (error) {
    console.error("oauth getAuthorizationDetails failed", error);
    return (
      <ErrorCard
        title="This authorization request can't be used"
        message={error.message || "It may have expired. Try connecting again."}
      />
    );
  }

  if ("redirect_url" in data) {
    redirect(data.redirect_url);
  }

  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const userName =
    (typeof meta.user_name === "string" && meta.user_name) ||
    data.user.email ||
    claims.email ||
    "you";
  const avatarUrl =
    typeof meta.avatar_url === "string" ? meta.avatar_url : undefined;
  const email = data.user.email || claims.email;
  const clientName = data.client.name?.trim() || "An application";
  const scopes = data.scope.split(/\s+/).filter(Boolean);

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="gap-3">
        <Brand />
        <div className="flex items-center gap-3">
          {data.client.logo_uri ? (
            <Avatar className="size-10 rounded-md">
              <AvatarImage src={data.client.logo_uri} alt="" />
              <AvatarFallback className="rounded-md">
                {clientName.slice(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          ) : null}
          <CardTitle className="break-words text-xl leading-snug">
            {clientName} wants to access your SupaSites account
          </CardTitle>
        </div>
        {data.client.uri ? (
          <CardDescription className="break-all">
            {data.client.uri}
          </CardDescription>
        ) : null}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-md border p-3">
          <Avatar className="size-9">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback>{userName.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="break-words text-sm font-medium">{userName}</span>
            {email && email !== userName ? (
              <span className="break-all text-xs text-muted-foreground">
                {email}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">The agent will be able to</span>
          <p className="text-sm text-muted-foreground">
            Publish pages, list them, read and answer comments on your behalf.
          </p>
        </div>

        {scopes.length > 0 ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Requested permissions</span>
            <ul className="flex flex-col gap-2">
              {scopes.map((scope) => (
                <li key={scope} className="flex items-center gap-2 text-sm">
                  <Badge variant="secondary">{scope}</Badge>
                  <span className="text-muted-foreground">
                    {SCOPE_DESCRIPTIONS[scope] ?? scope}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Separator />

        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">You will be sent back to</span>
          <RedirectTarget uri={data.redirect_uri} />
        </div>
      </CardContent>

      <CardFooter>
        <ConsentButtons authorizationId={data.authorization_id} />
      </CardFooter>
    </Card>
  );
}
