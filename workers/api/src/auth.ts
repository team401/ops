/// <reference types="@cloudflare/workers-types" />

import { createTeam401AuthHandlers, type Team401Identity } from "@team401/auth-worker";

export interface AuthEnv {
  DB: D1Database;
  DEVICE_BROKER_CREDENTIAL: string;
  DEVICE_BROKER_CREDENTIAL_STAGING?: string;
}

const authPaths = new Set([
  "/auth/session",
  "/auth/session/password-reset",
  "/auth/session/device/authorize",
  "/auth/session/device/token",
]);
const frontendOrigins = new Set(["https://ops.team401.org", "https://ops-staging.team401.org"]);

export function isAuthRoute(path: string) {
  return authPaths.has(path);
}

function frontendRequest(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) return request;
  const url = new URL(request.url);
  const frontend = new URL(origin);
  url.protocol = frontend.protocol;
  url.host = frontend.host;
  return new Request(url, request);
}

const OPS_SUBTEAMS = new Set(["mechanical", "electrical", "programming", "cad", "outreach", "finance"]);

// A member added in the central roster has no legacy Ops profile. Match the
// local profile by email, then create one from the central role when the
// member has never used Ops. The legacy UID stays the first choice.
async function resolveOpsUid(db: D1Database, identity: Team401Identity & { subteam?: string | null }) {
  const legacyUid = identity.applicationUserId ?? "";
  const byLegacyUid = legacyUid
    ? await db.prepare("SELECT uid FROM users WHERE uid = ?").bind(legacyUid).first<{ uid: string }>()
    : null;
  const profile = byLegacyUid ?? await db
    .prepare("SELECT uid FROM users WHERE lower(email) = lower(?) LIMIT 1")
    .bind(identity.email)
    .first<{ uid: string }>();
  if (profile) return profile.uid;
  const uid = `auth_${identity.memberId}`;
  const role = ["coach", "student_leader", "student"].includes(identity.role ?? "")
    ? (identity.role as string)
    : "student";
  const subteam =
    typeof identity.subteam === "string" && OPS_SUBTEAMS.has(identity.subteam)
      ? identity.subteam
      : null;
  await db
    .prepare(
      `INSERT INTO users (uid, display_name, email, role, subteam, certification_ids, created_at, must_reset_password)
       VALUES (?, ?, ?, ?, ?, '[]', ?, 0) ON CONFLICT(uid) DO NOTHING`,
    )
    .bind(uid, identity.displayName, identity.email, role, subteam, new Date().toISOString())
    .run();
  return uid;
}

function handlers(env: AuthEnv, brokerOrigin = "https://auth.team401.org") {
  // One Worker serves both environments and the broker binds a credential to
  // its environment, so staging requests must present the staging credential.
  const staging = brokerOrigin === "https://auth-staging.team401.org";
  return createTeam401AuthHandlers({
    application: "ops",
    getDatabase: () => env.DB,
    deviceBroker: {
      origin: brokerOrigin,
      credential: staging
        ? (env.DEVICE_BROKER_CREDENTIAL_STAGING ?? env.DEVICE_BROKER_CREDENTIAL)
        : env.DEVICE_BROKER_CREDENTIAL,
      // The broker otherwise treats only `staging.*` hosts as staging, and Ops
      // staging lives at `ops-staging.team401.org`.
      environment: staging ? "staging" : "prod",
      label: "Ops",
    },
    authOrigin: (incoming) => new URL(incoming.url).hostname.startsWith("ops-staging.")
      ? "https://auth-staging.team401.org"
      : "https://auth.team401.org",
    resolveIdentity: async (identity) => ({
      ...identity,
      memberId: await resolveOpsUid(env.DB, identity),
    }),
  });
}

export async function handleAuth(request: Request, env: AuthEnv, cors: Headers) {
  try {
    const path = new URL(request.url).pathname;
    const method = request.method;
    if (!frontendOrigins.has(request.headers.get("Origin") ?? "")) {
      return json({ error: "Open Ops on its production or staging domain to sign in." }, 403, cors);
    }
    const incoming = frontendRequest(request);
    const brokerOrigin = new URL(incoming.url).hostname.startsWith("ops-staging.")
      ? "https://auth-staging.team401.org"
      : "https://auth.team401.org";
    const auth = handlers(env, brokerOrigin);
    let response: Response;
    if (path === "/auth/session") {
      if (method === "GET") {
        const identity = await auth.getIdentity(incoming);
        const profile = identity && await env.DB.prepare("SELECT uid FROM users WHERE uid = ?").bind(identity.memberId).first();
        if (!profile) return json({ user: null }, 401, cors);
        response = json({ user: identity }, 200, cors);
      }
      else if (method === "POST") response = await auth.session.POST(incoming);
      else if (method === "DELETE") response = await auth.session.DELETE(incoming);
      else return methodNotAllowed(cors, "GET, POST, DELETE, OPTIONS");
    } else if (path === "/auth/session/device/authorize") {
      if (method !== "POST") return methodNotAllowed(cors, "POST, OPTIONS");
      response = await auth.deviceBroker.authorize(incoming);
    } else if (path === "/auth/session/device/token") {
      if (method !== "POST") return methodNotAllowed(cors, "POST, OPTIONS");
      response = await auth.deviceBroker.token(incoming);
    } else {
      if (method !== "POST") return methodNotAllowed(cors, "POST, OPTIONS");
      response = await auth.passwordReset.POST(incoming);
    }
    return withCors(response, cors);
  } catch (error) {
    console.error("Central authentication request failed", error);
    const message = error instanceof Error ? error.message : "Authentication request failed";
    const mappingError = message.includes("profile") || message.includes("identity could not be resolved");
    return json({ error: mappingError ? message : "The Ops session service could not complete sign-in." }, mappingError ? 403 : 500, cors);
  }
}

export async function authenticatedIdentity(request: Request, env: AuthEnv) {
  if (!frontendOrigins.has(request.headers.get("Origin") ?? "")) throw new Error("Unauthorized");
  const identity = await handlers(env).getIdentity(request);
  if (!identity) throw new Error("Unauthorized");
  return identity;
}

export async function authenticatedUid(request: Request, env: AuthEnv) {
  if (!frontendOrigins.has(request.headers.get("Origin") ?? "")) throw new Error("Unauthorized");
  const identity = await handlers(env).getIdentity(request);
  if (!identity) throw new Error("Unauthorized");
  return identity.memberId;
}

function withCors(response: Response, cors: Headers) {
  const headers = new Headers(response.headers);
  cors.forEach((value, key) => headers.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function json(body: unknown, status: number, headers: Headers) {
  const next = new Headers(headers);
  next.set("Content-Type", "application/json; charset=utf-8");
  next.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers: next });
}

function methodNotAllowed(headers: Headers, allow: string) {
  const next = new Headers(headers);
  next.set("Allow", allow);
  return new Response("Method not allowed", { status: 405, headers: next });
}
