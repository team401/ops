import { apiRequest } from "@/lib/api-request";

// The shared UI package no longer exports this type. These are the values the
// central Auth service sends back to this app.
type AuthorizationExchange = {
  code: string;
  codeVerifier: string;
  redirectUri: string;
};

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
}

export interface DeviceSignInStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

export type DeviceSignInPoll =
  | { status: "pending" }
  | {
      status: "approved";
      code: string;
      state: string;
      redirectUri: string;
      codeVerifier?: string;
    };

type SessionIdentity = { memberId: string; email: string; displayName: string };

function user(identity: SessionIdentity): AuthUser {
  return { uid: identity.memberId, email: identity.email, displayName: identity.displayName };
}

export async function fetchAuthSession() {
  try {
    const result = await apiRequest<{ user: SessionIdentity }>("/auth/session", { cache: "no-store" });
    return user(result.user);
  } catch {
    return null;
  }
}

export async function completeCentralSignIn({ code, codeVerifier, redirectUri }: AuthorizationExchange) {
  const result = await apiRequest<{ user: SessionIdentity }>("/auth/session", {
    method: "POST",
    body: JSON.stringify({ code, codeVerifier, redirectUri }),
  }, "Central sign-in could not be completed.");
  return user(result.user);
}

export function signOutSession() {
  return apiRequest<{ signedOut: true }>("/auth/session", { method: "DELETE" });
}

export function requestPasswordReset(email: string) {
  return apiRequest<{ requested: true }>("/auth/session/password-reset", { method: "POST", body: JSON.stringify({ email }) });
}

export function beginDeviceSignIn() {
  return apiRequest<DeviceSignInStart>(
    "/auth/session/device/authorize",
    { method: "POST", body: JSON.stringify({}) },
    "Could not create a sign-in code.",
  );
}

export function pollDeviceSignIn(deviceCode: string) {
  return apiRequest<DeviceSignInPoll>(
    "/auth/session/device/token",
    { method: "POST", body: JSON.stringify({ deviceCode }) },
    "Could not check the QR sign-in.",
  );
}
