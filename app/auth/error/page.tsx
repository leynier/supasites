import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Sign-in error",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function ErrorContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = Array.isArray(params.error) ? params.error[0] : params.error;
  const message = raw?.slice(0, 200);

  return (
    <p className="text-sm text-muted-foreground">
      {message || "An unspecified error occurred."}
    </p>
  );
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex min-h-[calc(100svh-3.5rem)] w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">Sign-in failed</CardTitle>
            <CardDescription>
              SupaSites could not finish signing you in with GitHub.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense>
              <ErrorContent searchParams={searchParams} />
            </Suspense>
          </CardContent>
          <CardFooter>
            <Button asChild className="w-full">
              <Link href="/auth/login">Try again</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
