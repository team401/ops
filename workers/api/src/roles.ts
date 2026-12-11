/// <reference types="@cloudflare/workers-types" />

import { requireNonImpersonated } from "@team401/auth-worker";
import { authenticatedIdentity, type AuthEnv } from "./auth";

export interface RolesEnv extends AuthEnv {
  AUTH_WORKER_URL?: string;
  AUTH_APP_CREDENTIAL?: string;
  AUTH_APP_CREDENTIAL_STAGING?: string;
}

const opsRoles = ["coach", "student_leader", "student"];
const rosterPath = "/admin/members";
const memberPath = /^\/admin\/members\/([^/]+)\/role$/;

export function isRolesRoute(path: string) {
  return path === rosterPath || memberPath.test(path);
}

class RoleError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type AuthMember = {
  id: string;
  displayName: string;
  email: string;
  opsRole: string | null;
  subteam: string | null;
  role: string | null;
  roleSource: string | null;
};

type AuthRoster = {
  application: string;
  roles: string[];
  subteams: { value: string; label: string }[];
  members: AuthMember[];
};

// Team 401 Auth owns the roster and the roles. Ops keeps a mirror of role and
// subteam in its own users table so task permissions keep working.
export async function handleRoles(request: Request, env: RolesEnv, cors: Headers) {
  try {
    const identity = await authenticatedIdentity(request, env);
    if (!requireNonImpersonated(identity)) {
      throw new RoleError(403, "This action is not available while signed in as another member.");
    }
    const path = new URL(request.url).pathname;
    const roster = await authRequest<AuthRoster>(request, env, "/api/applications/ops/members", {
      method: "GET",
    });
    const actor = roster.members.find((member) => sameEmail(member.email, identity.email));
    if (!actor || actor.role !== "coach") throw new RoleError(403, "Only coaches can change Ops roles.");

    if (path === rosterPath) {
      if (request.method !== "GET") return methodNotAllowed(cors, "GET, OPTIONS");
      return json(roster, 200, cors);
    }
    if (request.method !== "POST") return methodNotAllowed(cors, "POST, OPTIONS");

    const uid = decodeURIComponent(memberPath.exec(path)?.[1] ?? "");
    const target = await env.DB.prepare("SELECT uid, email FROM users WHERE uid = ?")
      .bind(uid)
      .first<{ uid: string; email: string }>();
    if (!target) throw new RoleError(404, "This account is not in the Ops roster.");
    // Ops user ids come from the old Firebase accounts, so the auth member is
    // matched by email until the two rosters share one id.
    const member = roster.members.find((candidate) => sameEmail(candidate.email, target.email));
    if (!member) throw new RoleError(404, "This account is not linked to a Team 401 Auth member.");

    const body = (await request.json().catch(() => ({}))) as { role?: unknown; subteam?: unknown };
    const role = typeof body.role === "string" ? body.role : "";
    if (!opsRoles.includes(role)) throw new RoleError(400, "Choose a valid Ops role.");
    const subteam =
      role === "coach"
        ? null
        : typeof body.subteam === "string" && body.subteam.trim()
          ? body.subteam.trim()
          : null;

    await authRequest(request, env, `/api/applications/ops/members/${encodeURIComponent(member.id)}/role`, {
      method: "POST",
      headers: { "x-actor-member-id": actor.id },
      body: JSON.stringify({ role, subteam }),
    });
    await env.DB.prepare("UPDATE users SET role = ?, subteam = ? WHERE uid = ?")
      .bind(role, subteam, uid)
      .run();
    return json({ status: true, role, subteam }, 200, cors);
  } catch (error) {
    if (error instanceof RoleError) return json({ error: error.message }, error.status, cors);
    const message = error instanceof Error ? error.message : "";
    if (message === "Unauthorized") return json({ error: "Sign in to change Ops roles." }, 401, cors);
    console.error("Ops role request failed", error);
    return json({ error: "The role change could not be completed." }, 500, cors);
  }
}

async function authRequest<T>(
  request: Request,
  env: RolesEnv,
  path: string,
  init: RequestInit,
): Promise<T> {
  const credential = credentialFor(request, env);
  if (!credential) throw new RoleError(503, "Role editing is not configured.");
  const response = await fetch(new URL(path, authOrigin(request, env)), {
    ...init,
    headers: {
      authorization: `Bearer ${credential}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new RoleError(response.status, roleErrorMessage(body.error));
  return body as T;
}

function authOrigin(request: Request, env: RolesEnv) {
  if (new URL(request.url).hostname.startsWith("ops-staging.")) return "https://auth-staging.team401.org";
  return env.AUTH_WORKER_URL ?? "https://auth.team401.org";
}

// The device broker already carries this application's credential, so the role
// calls reuse it when a separate credential is not set.
function credentialFor(request: Request, env: RolesEnv) {
  if (new URL(request.url).hostname.startsWith("ops-staging.")) {
    return (
      env.AUTH_APP_CREDENTIAL_STAGING ??
      env.AUTH_APP_CREDENTIAL ??
      env.DEVICE_BROKER_CREDENTIAL_STAGING ??
      env.DEVICE_BROKER_CREDENTIAL
    );
  }
  return env.AUTH_APP_CREDENTIAL ?? env.DEVICE_BROKER_CREDENTIAL;
}

function roleErrorMessage(code: string | undefined) {
  switch (code) {
    case "invalid_credential":
      return "The Ops role service is not configured correctly.";
    case "application_mismatch":
    case "forbidden":
      return "Only coaches can change Ops roles.";
    case "invalid_role":
      return "Choose a valid Ops role.";
    case "invalid_subteam":
      return "Choose a valid subteam.";
    case "not_found":
      return "This account is not in the Team 401 Auth roster.";
    case "member_disabled":
      return "This account is disabled in Team 401 Auth.";
    default:
      return "The role change could not be completed.";
  }
}

function sameEmail(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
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
