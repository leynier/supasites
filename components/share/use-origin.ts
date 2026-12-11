import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** The page origin in the browser; an empty string during server rendering. */
export function useOrigin() {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );
}
