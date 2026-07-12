import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge, extended for glyphkit's custom utilities.
 *
 * The generator ships `border-pixel[-thin|-thick|-chunky]` classes that set
 * border WIDTH + STYLE. Bare `twMerge` can't know that: anything shaped
 * `border-<unknown>` is classified as a border-COLOR class, so
 * `cn("border-pixel", "border-[var(--primary)]")` silently dropped
 * `border-pixel` (invisible Spinner, borderless Cards…). Registering the
 * pixel-border utilities as their own class group means they only conflict
 * with each other (`border-pixel border-pixel-thin` still resolves to one)
 * and never with border-color classes.
 */
const twMerge = extendTailwindMerge<"border-pixel">({
  extend: {
    classGroups: {
      "border-pixel": [
        "border-pixel",
        "border-pixel-thin",
        "border-pixel-thick",
        "border-pixel-chunky",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
