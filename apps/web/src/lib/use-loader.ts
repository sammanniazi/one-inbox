"use client";

import { useEffect } from "react";

/**
 * Runs `load` on mount (and whenever it changes), then every `intervalMs` if given.
 * Starting from a timer callback keeps state updates out of the effect body and cancels cleanly on unmount.
 */
export function useLoader(load: () => Promise<unknown>, intervalMs?: number) {
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = intervalMs ? setInterval(() => void load(), intervalMs) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, intervalMs]);
}
