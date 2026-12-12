"use client";

import { useEffect, useState } from "react";
import { startCentralSignIn } from "@/lib/central-sign-in";

// Send the browser through Team 401 Auth before showing any sign-in form.
export default function CentralSignInStartPage() {
  const [error, setError] = useState("");

  useEffect(() => {
    startCentralSignIn(new URLSearchParams(window.location.search).get("next")).catch(
      (reason) =>
        setError(reason instanceof Error ? reason.message : "Could not start sign-in."),
    );
  }, []);

  return (
    <main className="flex-1 flex items-center justify-center px-4">
      <div className="space-y-3 text-center">
        <p className="tracked-label text-sm text-steel">{error || "Signing in…"}</p>
        {error ? (
          <a className="btn-secondary inline-block px-4 py-2" href="/login">
            Use a password instead
          </a>
        ) : null}
      </div>
    </main>
  );
}
