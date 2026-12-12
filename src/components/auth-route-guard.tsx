"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { withBasePath } from "@/lib/base-path";

function isPublicPath(pathname: string) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  // The central sign-in pages must load before Ops has a session.
  return (
    normalized === "/" ||
    normalized === "/login" ||
    normalized === "/auth/start" ||
    normalized === "/auth/callback"
  );
}

export function AuthRouteGuard({ children }: { children: ReactNode }) {
  const { authUser, loading } = useAuth();
  const pathname = usePathname();
  const publicPath = isPublicPath(pathname);
  const mustSignIn = !loading && !authUser && !publicPath;

  useEffect(() => {
    if (!mustSignIn) return;
    if (window.sessionStorage.getItem("ops-signed-out") === "1") {
      const next = window.location.pathname + window.location.search;
      window.location.replace(
        withBasePath(`/login/?next=${encodeURIComponent(next)}`),
      );
      return;
    }
    const next = window.location.pathname + window.location.search;
    window.location.replace(
      withBasePath(`/auth/start?next=${encodeURIComponent(next)}`),
    );
  }, [mustSignIn]);

  if (loading && !publicPath) {
    return <main className="flex flex-1 items-center justify-center"><p className="tracked-label text-sm text-steel">Loading…</p></main>;
  }

  if (mustSignIn) {
    return <main className="flex flex-1 items-center justify-center"><p className="tracked-label text-sm text-steel">Redirecting to sign in…</p></main>;
  }

  return <>{children}</>;
}

