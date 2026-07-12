/**
 * Core components declare their motion-preset unions as literal lists so
 * the top-level `.d.ts` never references framer-motion types. These tests
 * guard those lists against drift from the actual preset maps in
 * `src/motion/variants/*`.
 */

import { describe, it, expect } from "vitest";
import { buttonVariantPresets } from "../motion/variants/button.js";
import { cardVariantPresets } from "../motion/variants/card.js";
import { cursorVariantPresets } from "../motion/variants/cursor.js";
import { dialogVariantPresets } from "../motion/variants/dialog.js";
import { BUTTON_MOTION_PRESETS } from "../components/Button.js";
import { CARD_MOTION_PRESETS } from "../components/Card.js";
import { ICON_ANIMATION_PRESETS } from "../components/Icon.js";
import { DIALOG_MOTION_PRESETS } from "../components/Dialog.js";

describe("motion preset literal lists stay in sync with variant maps", () => {
  it("Button presets match buttonVariantPresets", () => {
    expect([...BUTTON_MOTION_PRESETS].sort()).toEqual(Object.keys(buttonVariantPresets).sort());
  });

  it("Card presets match cardVariantPresets", () => {
    expect([...CARD_MOTION_PRESETS].sort()).toEqual(Object.keys(cardVariantPresets).sort());
  });

  it("Icon animation presets match cursorVariantPresets", () => {
    expect([...ICON_ANIMATION_PRESETS].sort()).toEqual(Object.keys(cursorVariantPresets).sort());
  });

  it("Dialog presets match dialogVariantPresets", () => {
    expect([...DIALOG_MOTION_PRESETS].sort()).toEqual(Object.keys(dialogVariantPresets).sort());
  });
});
