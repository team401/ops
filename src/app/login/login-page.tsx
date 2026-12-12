"use client";

import { useEffect } from "react";
import { centralAuthOrigin, safeNext } from "@/lib/central-sign-in";

// Sign-in always happens on the shared Team 401 Auth page. After a sign-out,
// open that page without a return path so it does not sign the member straight
// back in.
export default function LoginPage() {
  useEffect(() => {
    const next = safeNext(new URLSearchParams(window.location.search).get("next"));
    if (window.sessionStorage.getItem("ops-signed-out") === "1") {
      window.location.replace(`${centralAuthOrigin()}/login.html?application=ops`);
      return;
    }
    window.location.replace(`/auth/start?next=${encodeURIComponent(next)}`);
  }, []);

  return (
    <main className="flex-1 grid-paper flex items-center justify-center px-4">
      <p className="tracked-label text-sm text-steel">
        Taking you to Team 401 sign-in…
      </p>
    </main>
  );
}
