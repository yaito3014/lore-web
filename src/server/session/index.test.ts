import { describe, expect, it } from "vitest";
import { createLoginStore, createSessionStore, type Session } from "./index.ts";

const session = (expiresAt: number): Session => ({
  token: "lore-token",
  userId: "u1",
  userName: "Alice",
  expiresAt,
});

describe("createSessionStore", () => {
  it("returns a session by the id it was created under", () => {
    const store = createSessionStore({ now: () => 100 });
    const id = store.create(session(200));
    expect(store.get(id)).toEqual(session(200));
  });

  it("issues unguessable, distinct ids", () => {
    const store = createSessionStore({ now: () => 100 });
    const a = store.create(session(200));
    const b = store.create(session(200));
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("forgets a session once it expires", () => {
    let t = 100;
    const store = createSessionStore({ now: () => t });
    const id = store.create(session(200));
    t = 200;
    expect(store.get(id)).toBeUndefined();
  });

  it("removes a session", () => {
    const store = createSessionStore({ now: () => 100 });
    const id = store.create(session(200));
    store.remove(id);
    expect(store.get(id)).toBeUndefined();
  });

  it("does not find an unknown id", () => {
    expect(createSessionStore({ now: () => 0 }).get("nope")).toBeUndefined();
  });
});

describe("createLoginStore", () => {
  it("hands a pending login back once, by its state", () => {
    const logins = createLoginStore({ now: () => 0, ttlSeconds: 600 });
    logins.start("s1", { codeVerifier: "v1" });
    expect(logins.take("s1")).toEqual({ codeVerifier: "v1" });
    expect(logins.take("s1")).toBeUndefined();
  });

  it("drops a login left pending past its TTL", () => {
    let t = 0;
    const logins = createLoginStore({ now: () => t, ttlSeconds: 600 });
    logins.start("s1", { codeVerifier: "v1" });
    t = 600;
    expect(logins.take("s1")).toBeUndefined();
  });
});
