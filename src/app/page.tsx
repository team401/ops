"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { AuthLoading } from "@/components/auth-loading";

export default function RootPage() {
  const { authUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const next = window.location.pathname + window.location.search;
    router.replace(
      authUser
        ? "/board"
        : window.sessionStorage.getItem("ops-signed-out") === "1"
          ? "/login"
          : `/auth/start?next=${encodeURIComponent(next)}`,
    );
  }, [loading, authUser, router]);

  return <AuthLoading />;
}
