/**
 * Button — re-exported from @glyphkit/core.
 *
 * The styled+animated Button now lives in the design system. This shim
 * keeps the existing `@/components/ui/button` import path working so
 * consumers don't churn. New code can import directly from `@glyphkit/core`.
 */

export { Button, buttonVariants, type ButtonProps } from "@glyphkit/core";
