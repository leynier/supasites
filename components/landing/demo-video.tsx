export function DemoVideo() {
  return (
    <section aria-labelledby="demo-heading" className="border-b bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-col gap-2">
          <h2
            id="demo-heading"
            className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
          >
            See the review loop in one minute
          </h2>
          <p className="max-w-2xl text-base text-muted-foreground">
            Publish from your agent, collect anchored comments, ship v2 at the
            same URL
          </p>
        </div>
        <div className="overflow-hidden rounded-2xl border bg-muted/40">
          <video
            className="aspect-video w-full"
            controls
            playsInline
            preload="metadata"
            poster="/demo/supasites-demo-poster.jpg"
          >
            <source src="/demo/supasites-demo.mp4" type="video/mp4" />
          </video>
        </div>
      </div>
    </section>
  );
}
