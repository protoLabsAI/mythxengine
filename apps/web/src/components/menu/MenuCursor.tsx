"use client";

import { motion } from "framer-motion";
import { arrowVariants } from "@rpg-mcp/mythx-theme/motion";

interface MenuCursorProps {
  isSelected: boolean;
  isHovered: boolean;
}

export function MenuCursor({ isSelected, isHovered }: MenuCursorProps) {
  const variant = isSelected ? "selected" : isHovered ? "point" : "idle";

  return (
    <motion.span
      className="inline-block mr-2 font-pixel text-[var(--primary)]"
      variants={arrowVariants}
      animate={variant}
      aria-hidden="true"
    >
      ▸
    </motion.span>
  );
}
