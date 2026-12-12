import { completeCentralSignIn } from "@/lib/auth-api";

const FLOW_KEY = "team401-ops-sso";

export type CentralFlow = {
  state: string;
  verifier: string;
  redirectUri: string;
  next: string;
};

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

// Keep the return path on this site, so the callback cannot send the member to
// another origin.
export function safeNext(value: string | null): string {
  if (!value) return "/board";
  try {
    const target = new URL(value, window.location.origin);
    return target.origin === window.location.origin
      ? target.pathname + target.search + target.hash
      : "/board";
  } catch {
    return "/board";
  }
}

const PENDING_NEXT_KEY = "team401-ops-next";

// Keep the requested page in this tab while the browser visits Auth. Auth
// returns to /auth/start without a query, so the path must wait here.
export function rememberPendingNext(value: string | null) {
  if (value) window.sessionStorage.setItem(PENDING_NEXT_KEY, safeNext(value));
  else window.sessionStorage.removeItem(PENDING_NEXT_KEY);
}

export function takePendingNext(): string | null {
  const value = window.sessionStorage.getItem(PENDING_NEXT_KEY);
  window.sessionStorage.removeItem(PENDING_NEXT_KEY);
  return value;
}

export function centralAuthOrigin() {
  return window.location.hostname.startsWith("ops-staging.")
    ? "https://auth-staging.team401.org"
    : "https://auth.team401.org";
}

// Ask the central Auth page whether its session is live. The auth cookie is on
// the same site, so the browser sends it from Ops.
export async function centralSessionStatus(): Promise<"in" | "out" | "unknown"> {
  try {
    const response = await fetch(`${centralAuthOrigin()}/api/account/status`, {
      credentials: "include",
      cache: "no-store",
    });
    return response.ok ? "in" : "out";
  } catch {
    return "unknown";
  }
}

export async function signOutCentralSession() {
  await fetch(`${centralAuthOrigin()}/api/account/sign-out`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: "{}",
  }).catch(() => undefined);
}

// Send the browser to Team 401 Auth. If it has a session, it returns a code
// right away, so the member does not sign in a second time.
export async function startCentralSignIn(next: string | null) {
  const redirectUri = `${window.location.origin}/auth/callback`;
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
  const challenge = base64Url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  const flow: CentralFlow = { state, verifier, redirectUri, next: safeNext(next) };
  window.sessionStorage.setItem(FLOW_KEY, JSON.stringify(flow));
  const authorize = new URL("/authorize", centralAuthOrigin());
  authorize.searchParams.set("application", "ops");
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  window.location.assign(authorize.toString());
}

// Turn the code from Auth into an Ops session, then return to the page that
// started the sign-in.
export async function finishCentralSignIn(code: string, state: string) {
  const raw = window.sessionStorage.getItem(FLOW_KEY);
  window.sessionStorage.removeItem(FLOW_KEY);
  const flow = raw ? (JSON.parse(raw) as CentralFlow) : null;
  if (!flow || flow.state !== state)
    throw new Error("This sign-in link is not valid. Try again.");
  await completeCentralSignIn({
    code,
    codeVerifier: flow.verifier,
    redirectUri: flow.redirectUri,
  });
  return flow.next;
}
