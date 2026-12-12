import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberPendingNext, takePendingNext } from "./central-sign-in";

describe("pending sign-in next", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("window", {
      location: { origin: "https://ops-staging.team401.org" },
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the requested page after the Auth round trip", () => {
    rememberPendingNext("/board/123?tab=notes");
    expect(takePendingNext()).toBe("/board/123?tab=notes");
    expect(takePendingNext()).toBeNull();
  });

  it("replaces an old page when the member opens another one", () => {
    rememberPendingNext("/board/first");
    rememberPendingNext("/board/second");
    expect(takePendingNext()).toBe("/board/second");
  });

  it("clears the old page when /login has no next", () => {
    rememberPendingNext("/board/first");
    rememberPendingNext(null);
    expect(takePendingNext()).toBeNull();
  });

  it("drops a page on another site", () => {
    rememberPendingNext("https://example.com/takeover");
    expect(takePendingNext()).toBe("/board");
  });
});
