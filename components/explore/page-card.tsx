import Link from "next/link";
import { ArrowUpRight, Eye, MessageSquare } from "lucide-react";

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

export type ExplorePage = {
  id: string;
  slug: string;
  title: string;
  format: string;
  createdAt: string;
  ownerName: string;
  ownerAvatar: string | null;
  commentCount: number;
  viewCount: number;
};

const dateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function ExplorePageCard({ page }: { page: ExplorePage }) {
  return (
    <Link
      href={`/p/${page.slug}`}
      aria-label={`Open ${page.title}`}
      className="group min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="flex h-full flex-col transition-shadow group-hover:shadow-md">
        <CardHeader className="gap-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary">
              {page.format === "markdown" ? "Markdown" : "HTML"}
            </Badge>
            <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
          </div>
          <CardTitle>
            <h2 className="break-words leading-snug">{page.title}</h2>
          </CardTitle>
          <CardDescription>
            Published <time dateTime={page.createdAt}>{dateFormat.format(new Date(page.createdAt))}</time>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-3">
          <Avatar className="size-8">
            <AvatarImage src={page.ownerAvatar ?? undefined} alt="" />
            <AvatarFallback>{page.ownerName.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="min-w-0 break-words text-sm">{page.ownerName}</span>
        </CardContent>
        <CardFooter className="mt-auto flex-wrap gap-x-4 gap-y-2">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Eye className="size-4" aria-hidden />
            {page.viewCount.toLocaleString("en")} {page.viewCount === 1 ? "view" : "views"}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <MessageSquare className="size-4" aria-hidden />
            {page.commentCount.toLocaleString("en")} open {page.commentCount === 1 ? "comment" : "comments"}
          </span>
        </CardFooter>
      </Card>
    </Link>
  );
}
