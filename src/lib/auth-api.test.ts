import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginDeviceSignIn,
  completeCentralSignIn,
  pollDeviceSignIn,
} from "./auth-api";

type Reply = { status?: number; body: unknown };
type Call = { url: string; method?: string; body: unknown };

function recordingFetch(replies: Reply[]) {
  const calls: Call[] = [];
  const fn = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    const reply = replies.shift();
    if (!reply) throw new Error(`Unexpected fetch to ${String(input)}`);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fn, calls };
}

const start = {
  deviceCode: "device-code-123",
  userCode: "ABCD-EFGH",
  verificationUri: "https://auth-staging.team401.org/activate",
  verificationUriComplete: "https://auth-staging.team401.org/activate?code=ABCD-EFGH",
  expiresIn: 300,
  interval: 2,
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_OPS_API_URL = "https://ops-api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_OPS_API_URL;
});

describe("beginDeviceSignIn", () => {
  it("creates a broker code and returns the authorization", async () => {
    const { fn, calls } = recordingFetch([{ body: start }]);
    vi.stubGlobal("fetch", fn);

    await expect(beginDeviceSignIn()).resolves.toEqual(start);
    expect(calls).toEqual([
      {
        url: "https://ops-api.test/auth/session/device/authorize",
        method: "POST",
        body: {},
      },
    ]);
  });
});

describe("pollDeviceSignIn", () => {
  it("posts the device code and reports a pending approval", async () => {
    const { fn, calls } = recordingFetch([{ body: { status: "pending" } }]);
    vi.stubGlobal("fetch", fn);

    await expect(pollDeviceSignIn("device-code-123")).resolves.toEqual({
      status: "pending",
    });
    expect(calls).toEqual([
      {
        url: "https://ops-api.test/auth/session/device/token",
        method: "POST",
        body: { deviceCode: "device-code-123" },
      },
    ]);
  });

  it("returns the approved exchange details", async () => {
    const approved = {
      status: "approved",
      code: "code-abc",
      state: "state-1",
      redirectUri: "https://ops-staging.team401.org/auth/callback",
      codeVerifier: "verifier-1",
    };
    const { fn } = recordingFetch([{ body: approved }]);
    vi.stubGlobal("fetch", fn);

    await expect(pollDeviceSignIn("device-code-123")).resolves.toEqual(approved);
  });

  it("rejects with slow_down when the broker throttles polling", async () => {
    const { fn } = recordingFetch([
      { status: 429, body: { error: "slow_down" } },
    ]);
    vi.stubGlobal("fetch", fn);

    await expect(pollDeviceSignIn("device-code-123")).rejects.toThrow("slow_down");
  });
});

describe("completeCentralSignIn", () => {
  it("exchanges the approved code for an Ops session", async () => {
    const { fn, calls } = recordingFetch([
      { body: { user: { memberId: "member-1", email: "member@team401.org", displayName: "Member" } } },
    ]);
    vi.stubGlobal("fetch", fn);

    await expect(
      completeCentralSignIn({
        code: "code-abc",
        codeVerifier: "verifier-1",
        redirectUri: "https://ops-staging.team401.org/auth/callback",
      }),
    ).resolves.toEqual({
      uid: "member-1",
      email: "member@team401.org",
      displayName: "Member",
    });
    expect(calls).toEqual([
      {
        url: "https://ops-api.test/auth/session",
        method: "POST",
        body: {
          code: "code-abc",
          codeVerifier: "verifier-1",
          redirectUri: "https://ops-staging.team401.org/auth/callback",
        },
      },
    ]);
  });
});
