import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || "";

/** The configured sharing origin, falling back to the browser's origin. */
export function useOrigin() {
  return useSyncExternalStore(
    noopSubscribe,
    () => configuredOrigin || window.location.origin,
    () => configuredOrigin,
  );
}
