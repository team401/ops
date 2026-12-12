"use client";

import { useEffect } from "react";
import { safeNext } from "@/lib/central-sign-in";

// Start the shared Team 401 flow again. It sends the member back to Ops after
// the password sign-in. Sending them straight to the Auth password page lost
// the return path, so they landed on the Auth page after signing in.
export default function LoginPage() {
  useEffect(() => {
    const next = safeNext(
      new URLSearchParams(window.location.search).get("next"),
    );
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
