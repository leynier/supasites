import { DemoVideo } from "@/components/landing/demo-video";
import { Features } from "@/components/landing/features";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { ReviewLoop } from "@/components/landing/review-loop";
import { SupabaseStack } from "@/components/landing/supabase-stack";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://supasites.vercel.app"
).replace(/\/+$/, "");

const MCP_URL = `${SITE_URL}/mcp`;
const GITHUB_URL = "https://github.com/leynier/supasites";

export default function Home() {
  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] w-full flex-col overflow-x-clip">
      <Hero mcpUrl={MCP_URL} githubUrl={GITHUB_URL} />
      <DemoVideo />
      <ReviewLoop />
      <Features />
      <SupabaseStack githubUrl={GITHUB_URL} />
      <FinalCta mcpUrl={MCP_URL} githubUrl={GITHUB_URL} />
    </main>
  );
}
