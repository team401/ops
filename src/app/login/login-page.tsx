"use client";

import { useEffect } from "react";
import { centralAuthOrigin } from "@/lib/central-sign-in";

// The password form lives on the shared Team 401 Auth page. This route goes
// there without a return path, so a failed central sign-in cannot loop back
// through the app.
export default function LoginPage() {
  useEffect(() => {
    window.location.replace(
      `${centralAuthOrigin()}/login.html?application=ops`,
    );
  }, []);

  return (
    <main className="flex-1 grid-paper flex items-center justify-center px-4">
      <p className="tracked-label text-sm text-steel">
        Taking you to Team 401 sign-in…
      </p>
    </main>
  );
}
