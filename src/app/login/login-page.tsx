"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Team401SignIn } from "@team401/web-ui";
import { useAuth } from "@/context/auth-context";
import {
  beginDeviceSignIn,
  completeCentralSignIn,
  pollDeviceSignIn,
  requestPasswordReset,
  type DeviceSignInStart,
} from "@/lib/auth-api";

const QR_ERRORS: Record<string, string> = {
  expired_or_used: "This sign-in code expired. Get a new code.",
  denied: "This sign-in was denied. Get a new code.",
  application_mismatch: "This sign-in code belongs to another application.",
  invalid_client: "QR sign-in is not configured for this environment.",
  origin_denied: "QR sign-in is not configured for this environment.",
  too_many_requests: "Too many attempts. Wait a minute, then get a new code.",
};

function qrErrorMessage(code: string) {
  return QR_ERRORS[code] ?? (code || "Could not finish QR sign-in.");
}

type QrState =
  | { kind: "creating" }
  | { kind: "waiting"; device: DeviceSignInStart & { image: string } }
  | { kind: "failed"; message: string };

export default function LoginPage() {
  const { authUser, loading, refreshSession } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<QrState | null>(null);
  function destination() {
    const next = new URLSearchParams(window.location.search).get("next");
    if (!next?.startsWith("/")) return "/board";
    const target = new URL(next, window.location.origin);
    return target.origin === window.location.origin ? target.pathname + target.search + target.hash : "/board";
  }

  useEffect(() => {
    if (!loading && authUser) router.replace(destination());
  }, [authUser, loading, router]);

  async function handleResetRequest(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setResetMessage(null);
    try {
      await requestPasswordReset(email.trim().toLowerCase());
      setResetMessage("If that address has an account, Team 401 Auth sent a reset link. Check spam or junk mail if it does not arrive within a few minutes.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The reset request failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function beginQrSignIn() {
    setQr({ kind: "creating" });
    try {
      const start = await beginDeviceSignIn();
      const image = await QRCode.toDataURL(start.verificationUriComplete, { width: 360, margin: 1, errorCorrectionLevel: "M" });
      setQr({ kind: "waiting", device: { ...start, image } });
    } catch (caught) {
      setQr({
        kind: "failed",
        message: caught instanceof Error ? caught.message : "Could not create a sign-in code.",
      });
    }
  }

  const deviceCode = qr?.kind === "waiting" ? qr.device.deviceCode : null;

  useEffect(() => {
    if (!deviceCode) return;
    let cancelled = false;
    let timer: number | undefined;
    let interval = 2000;
    const poll = async () => {
      try {
        const result = await pollDeviceSignIn(deviceCode);
        if (result.status === "approved") {
          await completeCentralSignIn({
            code: result.code,
            codeVerifier: result.codeVerifier ?? deviceCode,
            redirectUri: result.redirectUri,
          });
          if (!(await refreshSession())) {
            throw new Error("Your device was approved, but Ops could not establish a browser session.");
          }
          if (!cancelled) router.replace(destination());
          return;
        }
        if (!cancelled) timer = window.setTimeout(poll, interval);
      } catch (caught) {
        if (cancelled) return;
        const message = caught instanceof Error ? caught.message : "";
        if (message === "slow_down" || message === "too_many_requests") {
          interval += 2000;
          timer = window.setTimeout(poll, interval);
          return;
        }
        setQr({ kind: "failed", message: qrErrorMessage(message) });
      }
    };
    timer = window.setTimeout(poll, interval);
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [deviceCode, refreshSession, router]);

  const waiting = qr?.kind === "waiting" ? qr.device : null;
  const creating = qr?.kind === "creating";
  const qrFailed = qr?.kind === "failed" ? qr.message : null;

  if (!resetMode && !qr) {
    return <main className="flex-1 grid-paper flex items-center justify-center px-4">
      <div className="bg-paper-raised border border-steel-line rounded w-full max-w-sm p-8 space-y-4">
        <Team401SignIn
          application="ops"
          authOrigin={typeof window !== "undefined" && window.location.hostname.endsWith(".pages.dev") ? `${window.location.origin}/api/central-auth` : undefined}
          completeSignIn={async (authorization) => {
            await completeCentralSignIn(authorization);
            if (!await refreshSession()) throw new Error("Your credentials were accepted, but Ops could not establish a browser session.");
          }}
          onAuthenticated={() => router.replace(destination())}
          onForgotPassword={() => { setError(null); setResetMessage(null); setResetMode(true); }}
          heading="401 Ops"
        />
        <button type="button" className="btn-secondary w-full" onClick={() => void beginQrSignIn()}>Sign in with a QR code</button>
      </div>
    </main>;
  }

  return <main className="flex-1 grid-paper flex items-center justify-center px-4">
    <form onSubmit={qr ? (event) => event.preventDefault() : handleResetRequest} className="bg-paper-raised border border-steel-line rounded w-full max-w-sm p-8 space-y-5">
      <div><p className="tracked-label text-xs text-blueprint mb-1">401 Ops</p><h1 className="text-xl font-semibold">{resetMode ? "Reset your password" : "Sign in with a QR code"}</h1><p className="text-sm text-steel mt-1">{resetMode ? "Enter your Team 401 account email and we’ll send you a reset link." : "Scan this code with your phone camera, then approve it on the Team 401 page. An owner can choose who signs in."}</p></div>
      {resetMode ? <>
        <label className="block"><span className="tracked-label text-xs text-steel">Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="input mt-1" required autoComplete="email" /></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {resetMessage && <p role="status" className="rounded border border-steel-line bg-surface px-3 py-2 text-sm text-steel">{resetMessage}</p>}
        <button type="submit" disabled={submitting} className="btn-primary w-full">{submitting ? "Sending…" : "Send reset link"}</button>
        <button type="button" className="w-full text-sm font-medium text-blueprint hover:underline" onClick={() => { setResetMode(false); setError(null); }}>Back to sign in</button>
      </> : <>
        {creating && <div className="flex min-h-64 items-center justify-center text-sm text-steel">Creating secure code…</div>}
        {/* eslint-disable-next-line @next/next/no-img-element -- the QR code is a generated data URL */}
        {waiting && <img src={waiting.image} alt="QR code for signing in this device" className="mx-auto w-full max-w-[300px] rounded-lg bg-white p-2" />}
        {waiting && <p className="text-center text-sm text-steel">Code <strong className="tracked-label text-ink">{waiting.userCode}</strong> — or open <a className="font-medium text-blueprint hover:underline" href={waiting.verificationUriComplete} target="_blank" rel="noreferrer">the approval page</a> on this device.</p>}
        {qrFailed && <p role="alert" className="text-sm text-danger">{qrFailed}</p>}
        <p className="text-sm text-steel" role="status" aria-live="polite">{waiting ? "Waiting for approval…" : ""}</p>
        <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={() => { setQr(null); }}>Use password</button><button type="button" className="btn-primary" disabled={creating} onClick={() => void beginQrSignIn()}>New code</button></div>
      </>}
    </form>
  </main>;
}
