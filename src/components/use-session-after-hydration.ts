"use client";

import { useSession } from "next-auth/react";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * useSession, but "loading" until this component has hydrated. The server renders before it
 * knows the session; if the session request comes back first, rendering it during hydration
 * gives React different HTML and a hydration error (#418).
 */
export function useSessionAfterHydration() {
  const live = useSession();
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return hydrated ? live : { data: null, status: "loading" as const };
}
