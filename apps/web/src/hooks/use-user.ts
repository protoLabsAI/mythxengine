"use client";

import { useEffect, useState } from "react";

export interface User {
  id: string;
  email: string;
  roles?: ("admin" | "gm" | "player")[];
}

interface UseUserReturn {
  user: User | null;
  isLoading: boolean;
  isAdmin: boolean;
  isLoggedIn: boolean;
}

export function useUser(): UseUserReturn {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchUser() {
      try {
        const response = await fetch("/api/users/me", {
          credentials: "include",
        });

        if (response.ok) {
          const data = await response.json();
          // Payload returns { user: {...} } or { user: null }
          setUser(data.user ?? null);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }

    fetchUser();
  }, []);

  const isLoggedIn = user !== null;
  const isAdmin = user?.roles?.includes("admin") ?? false;

  return { user, isLoading, isAdmin, isLoggedIn };
}
