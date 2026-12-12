"use client";

import { useEffect, useRef, useState } from "react";
import { finishCentralSignIn } from "@/lib/central-sign-in";

// Turn the one-time code from Team 401 Auth into an Ops session.
export default function CentralSignInCallbackPage() {
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const parameters = new URLSearchParams(window.location.search);
    const code = parameters.get("code");
    const state = parameters.get("state");
    if (!code || !state) {
      queueMicrotask(() => setError("This sign-in link is not valid. Try again."));
      return;
    }
    finishCentralSignIn(code, state)
      .then((next) => window.location.replace(next))
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Could not finish sign-in.",
        ),
      );
  }, []);

  return (
    <main className="flex-1 flex items-center justify-center px-4">
      <div className="space-y-3 text-center">
        <p className="tracked-label text-sm text-steel">
          {error || "Signing you in…"}
        </p>
        {error ? (
          <a className="btn-secondary inline-block px-4 py-2" href="/login">
            Sign in with a password
          </a>
        ) : null}
      </div>
    </main>
  );
}
