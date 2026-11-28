import * as React from "react";

/**
 * `useLayoutEffect` in the browser, `useEffect` on the server.
 *
 * Layout effects never run during server rendering, and React 18 logs a
 * warning when a component that calls `useLayoutEffect` renders on the
 * server. Neither hook runs on the server, so swapping in `useEffect` there
 * changes nothing but the warning; in the browser this is `useLayoutEffect`.
 */
export const useIsomorphicLayoutEffect: typeof React.useLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;
