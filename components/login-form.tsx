"use client";

import { useState } from "react";
import { Github, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function LoginForm({ next = "/dashboard" }: { next?: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (error) throw error;
      // On success the browser navigates to GitHub, so keep the loading state.
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not start GitHub sign-in",
      );
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">Sign in to SupaSites</CardTitle>
        <CardDescription>
          Publish pages from your coding agent, share the link and read the
          comments back.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={handleSignIn}
          disabled={isLoading}
        >
          {isLoading ? <Loader2 className="animate-spin" /> : <Github />}
          {isLoading ? "Redirecting to GitHub..." : "Sign in with GitHub"}
        </Button>
        {error && (
          <p role="alert" className="text-center text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
      <CardFooter>
        <p className="w-full text-center text-xs text-muted-foreground">
          Your GitHub username and avatar are shown on the pages you publish
          and the comments you leave.
        </p>
      </CardFooter>
    </Card>
  );
}
