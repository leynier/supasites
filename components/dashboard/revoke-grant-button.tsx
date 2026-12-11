"use client";

import { useState, useTransition, type MouseEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { revokeGrantAction } from "@/app/dashboard/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";

export function RevokeGrantButton({
  clientId,
  name,
}: {
  clientId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function onConfirm(event: MouseEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await revokeGrantAction(clientId);
      if (result.ok) {
        setOpen(false);
        toast.success(`Revoked access for ${name}`);
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!isPending) setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          Revoke
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            Revoke access for {name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {name} is signed out right away and can no longer publish or read
            your pages. You can connect it again later from the Connect page.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Revoke access
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
