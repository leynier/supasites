import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Compass, LayoutDashboard, Plug } from "lucide-react";
import { AuthButton } from "@/components/auth-button";
import { HeaderNotifications } from "@/components/notifications/header-notifications";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/connect", label: "Connect", icon: Plug },
  { href: "/explore", label: "Explore", icon: Compass },
] as const;

// Account controls read cookies and stream inside their Suspense boundaries.
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-14 w-full border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-full items-center gap-2 px-3 sm:gap-4 sm:px-6">
        <Link
          href="/"
          aria-label="SupaSites home"
          className="flex shrink-0 items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Image src="/logo.svg" alt="" width={28} height={28} className="size-7" />
          <span className="hidden min-[390px]:inline">SupaSites</span>
        </Link>

        <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Main">
          {NAV_LINKS.map(({ href, label, icon: Icon }) => (
            <Button
              key={href}
              asChild
              variant="ghost"
              size="sm"
              className="px-2 text-muted-foreground sm:px-3"
            >
              <Link href={href} aria-label={label}>
                <Icon className="sm:hidden" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            </Button>
          ))}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
          <Suspense fallback={null}>
            <HeaderNotifications />
          </Suspense>
          <ThemeSwitcher />
          <Suspense fallback={<Skeleton className="h-8 w-20" />}>
            <AuthButton />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
