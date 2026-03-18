/**
 * Desktop Overrides — Shims for Next.js imports
 *
 * Vite aliases redirect `next/link` and `next/navigation` here.
 * This lets web app components work in the Vite SPA without changes.
 */

import React from "react";
import {
  Link as RouterLink,
  useNavigate,
  useParams as rrUseParams,
  useLocation,
  type LinkProps as RouterLinkProps,
} from "react-router-dom";

// =============================================================================
// next/link → react-router-dom Link
// =============================================================================

interface NextLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string | { pathname: string; query?: Record<string, string> };
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
  children?: React.ReactNode;
}

/**
 * Drop-in replacement for next/link's default export.
 * Converts `href` prop to react-router-dom's `to` prop.
 */
const Link = React.forwardRef<HTMLAnchorElement, NextLinkProps>(function NextLinkShim(props, ref) {
  // Destructure to consume Next.js-only props; pass the rest to the DOM
  const { href, replace, children, prefetch, scroll, ...rest } = props;
  void prefetch;
  void scroll;
  const to =
    typeof href === "string"
      ? href
      : `${href.pathname}${href.query ? "?" + new URLSearchParams(href.query).toString() : ""}`;

  // External links (starts with http or /admin)
  if (to.startsWith("http") || to.startsWith("/admin")) {
    return (
      <a href={to} ref={ref} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <RouterLink to={to} replace={replace} ref={ref} {...(rest as Omit<RouterLinkProps, "to">)}>
      {children}
    </RouterLink>
  );
});

// Default export = next/link
export default Link;

// =============================================================================
// next/navigation → react-router-dom hooks
// =============================================================================

/**
 * Shim for next/navigation's useRouter()
 */
export function useRouter() {
  const navigate = useNavigate();
  const location = useLocation();

  return {
    push: (url: string) => navigate(url),
    replace: (url: string) => navigate(url, { replace: true }),
    back: () => navigate(-1),
    forward: () => navigate(1),
    refresh: () => navigate(0),
    prefetch: () => {
      /* no-op in SPA */
    },
    pathname: location.pathname,
  };
}

/**
 * Shim for next/navigation's useParams()
 * react-router-dom's useParams returns Record<string, string | undefined>
 * Next.js returns Record<string, string | string[]>
 */
export function useParams() {
  return rrUseParams();
}

/**
 * Shim for next/navigation's usePathname()
 */
export function usePathname() {
  const location = useLocation();
  return location.pathname;
}

/**
 * Shim for next/navigation's useSearchParams()
 */
export function useSearchParams() {
  const location = useLocation();
  return new URLSearchParams(location.search);
}

/**
 * Shim for next/navigation's notFound()
 * In the SPA, we just throw to trigger error boundary or redirect.
 */
export function notFound(): never {
  throw new Response("Not Found", { status: 404 });
}

/**
 * Shim for next/navigation's redirect()
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function redirect(_url: string): never {
  throw new Error("redirect() called outside of a route handler");
}
