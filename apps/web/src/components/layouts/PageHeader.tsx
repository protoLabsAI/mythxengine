"use client";

import Link from "next/link";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

export interface NavLink {
  label: string;
  href: string;
}

export interface PageHeaderProps {
  /** Page title (displayed in primary color) */
  title: string;
  /** Icon name from mythx-theme */
  icon?: string;
  /** Navigation links on the right */
  nav?: NavLink[];
  /** Optional extra actions (buttons, etc.) on the right */
  actions?: React.ReactNode;
  /** Border color override (default: --primary) */
  borderColor?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PageHeader — reusable page header with icon, title, and nav links.
 *
 * Usage:
 * ```tsx
 * <PageHeader
 *   title="PLAY"
 *   icon="ui-play"
 *   nav={[{ label: "MENU", href: "/" }, { label: "WORLDS", href: "/worlds" }]}
 * />
 * ```
 */
export function PageHeader({ title, icon, nav, actions, borderColor, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "px-4 py-2 flex items-center justify-between flex-shrink-0",
        "border-b-4 bg-[var(--surface)]",
        className
      )}
      style={{ borderColor: borderColor || "var(--primary)" }}
    >
      <div className="flex items-center gap-3">
        {icon && <Icon name={icon} size="sm" className="text-[var(--primary)]" />}
        <span className={cn(typo.heading, "text-[var(--primary)]")}>{title}</span>
      </div>
      <div className="flex items-center gap-4">
        {nav?.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              typo.label,
              "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            )}
          >
            {link.label}
          </Link>
        ))}
        {actions}
      </div>
    </header>
  );
}
