"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

function useSignOut() {
  const router = useRouter();

  return async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };
}

export function LogoutButton({ className }: { className?: string }) {
  const signOut = useSignOut();

  return (
    <Button variant="outline" size="sm" className={className} onClick={signOut}>
      <LogOut />
      Sign out
    </Button>
  );
}

export function SignOutMenuItem() {
  const signOut = useSignOut();

  return (
    <DropdownMenuItem onSelect={() => void signOut()}>
      <LogOut />
      Sign out
    </DropdownMenuItem>
  );
}
