"use client";

import { useMemo } from "react";
import { GameMenu, type MenuOption } from "@/components/menu";
import { useUser } from "@/hooks/use-user";

const baseMenuOptions: MenuOption[] = [
  {
    id: "play",
    label: "PLAY",
    description: "Continue or start a new adventure",
    href: "/play",
    transitionStyle: "scanline",
  },
  {
    id: "chat",
    label: "CHAT",
    description: "Talk with your AI assistant",
    href: "/chat",
    transitionStyle: "fade",
  },
  {
    id: "worlds",
    label: "WORLDS",
    description: "Browse and manage world packs",
    href: "/worlds",
    transitionStyle: "wipe",
  },
  {
    id: "generate",
    label: "GENERATE",
    description: "Create a new world",
    href: "/generate",
    transitionStyle: "fade",
  },
  {
    id: "image-gen",
    label: "IMAGE GEN",
    description: "Generate RPG artwork with AI",
    href: "/image-gen",
    transitionStyle: "fade",
  },
];

const adminOption: MenuOption = {
  id: "admin",
  label: "ADMIN",
  description: "Manage content in Payload CMS",
  href: "/admin",
  external: true,
};

/**
 * HomeClient - Client component containing menu logic
 *
 * Handles user state and menu rendering while allowing
 * the parent page to remain a server component.
 */
export function HomeClient() {
  const { isAdmin, isLoading } = useUser();

  const menuOptions = useMemo(() => {
    if (isAdmin) {
      return [...baseMenuOptions, adminOption];
    }
    return baseMenuOptions;
  }, [isAdmin]);

  if (isLoading) {
    return (
      <div className="bg-(--surface) border-2 border-(--foreground-muted)/30 p-8">
        <p className="font-pixel text-sm text-(--foreground-muted) text-center animate-pixel-pulse">
          Loading...
        </p>
      </div>
    );
  }

  return <GameMenu options={menuOptions} />;
}
