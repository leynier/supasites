"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { decideAuthorization, type ConsentState } from "./actions";

const initialState: ConsentState = { error: null };

export function ConsentButtons({ authorizationId }: { authorizationId: string }) {
  const [state, formAction, isPending] = useActionState(
    decideAuthorization,
    initialState,
  );

  return (
    <form action={formAction} className="flex w-full flex-col gap-3">
      <input type="hidden" name="authorization_id" value={authorizationId} />
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="submit"
          name="decision"
          value="deny"
          variant="outline"
          disabled={isPending}
        >
          Deny
        </Button>
        <Button
          type="submit"
          name="decision"
          value="approve"
          disabled={isPending}
        >
          {isPending ? "Working..." : "Approve"}
        </Button>
      </div>
    </form>
  );
}
