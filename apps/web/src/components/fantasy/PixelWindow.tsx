/**
 * PixelWindow — re-export shim mapping the legacy fantasy `<PixelWindow>` API
 * onto the generic `<Frame>` from @mythxengine/glyphkit. The `variant` enum
 * differed slightly (`default`/`ornate`/`simple`); we map both to Frame's
 * variants and keep the same prop surface for the call sites.
 */

import * as React from "react";
import { Frame, type FrameProps } from "@mythxengine/glyphkit";

export interface PixelWindowProps extends Omit<FrameProps, "variant"> {
  /** Legacy variant set — narrower than Frame's. */
  variant?: "default" | "ornate" | "simple";
}

export function PixelWindow({ variant = "default", ...props }: PixelWindowProps) {
  return <Frame variant={variant} {...props} />;
}

export default PixelWindow;
