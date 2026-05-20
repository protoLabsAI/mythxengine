/**
 * Button — re-exported from @mythxengine/glyphkit.
 *
 * The styled+animated Button now lives in the design system. This shim
 * keeps the existing `@/components/ui/button` import path working so
 * consumers don't churn. New code can import directly from `@mythxengine/glyphkit`.
 */

export { Button, buttonVariants, type ButtonProps } from "@mythxengine/glyphkit";
