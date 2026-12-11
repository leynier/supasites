/**
 * Tiny step runner shared by the e2e scripts.
 *
 * Steps run in order and share one context object. Each step may return a short detail string
 * that is printed after `PASS`. The first failure stops the run. Steps register cleanups with
 * `ctx.defer()` as soon as they create something; cleanups always run, in reverse order.
 * Later waves append steps to the exported arrays.
 */

export type Deferred = { name: string; run: () => Promise<unknown> };

export type BaseContext = {
  /** Registers a cleanup that always runs at the end (last registered runs first). */
  defer(name: string, run: () => Promise<unknown>): void;
};

export type Step<C extends BaseContext> = {
  name: string;
  run(ctx: C): Promise<string | void>;
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message + (error.cause ? ` (cause: ${errorMessage(error.cause)})` : "") : String(error);

/** Thrown by a step that cannot run here (e.g. a missing optional token); printed as SKIP, not a failure. */
export class SkipStep extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SkipStep";
  }
}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Runs `steps` against `ctx` (without its `defer`), then every deferred cleanup; exits the process. */
export async function runSteps<C extends BaseContext>(
  title: string,
  init: Omit<C, "defer">,
  steps: Step<C>[],
): Promise<never> {
  const deferred: Deferred[] = [];
  const defer = (name: string, run: () => Promise<unknown>) => {
    deferred.push({ name, run });
  };
  const ctx = { ...init, defer } as unknown as C;

  console.log(`# ${title}`);
  let passed = 0;
  let skipped = 0;
  let failed: string | null = null;
  const started = Date.now();

  try {
    for (const step of steps) {
      try {
        const detail = await step.run(ctx);
        passed++;
        console.log(`PASS ${step.name}${detail ? ` — ${detail}` : ""}`);
      } catch (error) {
        if (error instanceof SkipStep) {
          skipped++;
          console.log(`SKIP ${step.name}: ${error.message}`);
          continue;
        }
        failed = step.name;
        console.log(`FAIL ${step.name}: ${errorMessage(error)}`);
        break;
      }
    }
  } finally {
    let cleanupFailures = 0;
    for (const item of deferred.reverse()) {
      try {
        await item.run();
        console.log(`CLEANUP ${item.name}`);
      } catch (error) {
        cleanupFailures++;
        console.log(`FAIL cleanup ${item.name}: ${errorMessage(error)}`);
      }
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const status = failed ? `FAILED at "${failed}"` : cleanupFailures ? "PASSED (cleanup failed)" : "PASSED";
    console.log(`# ${title}: ${status} — ${passed}/${steps.length} steps${skipped ? ` (${skipped} skipped)` : ""}, ${cleanupFailures} cleanup failures, ${seconds}s`);
    process.exit(failed || cleanupFailures ? 1 : 0);
  }
}
