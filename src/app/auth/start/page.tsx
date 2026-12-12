"use client";

import { useEffect, useState } from "react";
import { startCentralSignIn, takePendingNext } from "@/lib/central-sign-in";
import { AuthLoading } from "@/components/auth-loading";

// Send the browser through Team 401 Auth before showing any sign-in form.
export default function CentralSignInStartPage() {
  const [error, setError] = useState("");

  useEffect(() => {
    // Auth returns here without a query after a password sign-in, so fall back
    // to the page that sent the member to /login.
    const remembered = takePendingNext();
    const next =
      new URLSearchParams(window.location.search).get("next") ?? remembered;
    startCentralSignIn(next).catch(
      (reason) =>
        setError(reason instanceof Error ? reason.message : "Could not start sign-in."),
    );
  }, []);

  if (!error) return <AuthLoading />;

  return (
    <main className="flex-1 flex items-center justify-center px-4">
      <div className="space-y-3 text-center">
        <p className="tracked-label text-sm text-steel">{error}</p>
        <a className="btn-secondary inline-block px-4 py-2" href="/login">
          Use a password instead
        </a>
      </div>
    </main>
  );
}
