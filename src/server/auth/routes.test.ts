import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLoginStore, createSessionStore, SESSION_COOKIE } from "#session";
import {
  createAuthRoutes,
  type IdentityProvider,
  type LoreTokenIssuer,
} from "./routes.ts";

const NOW = 1_000;

function setup(
  overrides: { idp?: Partial<IdentityProvider>; issuer?: LoreTokenIssuer } = {},
) {
  const idp: IdentityProvider = {
    startLogin: async () => ({
      url: new URL("https://idp.example/authorize?x=1"),
      state: "state-1",
      codeVerifier: "verifier-1",
    }),
    finishLogin: async (params, login) => {
      expect(login).toEqual({ state: "state-1", codeVerifier: "verifier-1" });
      return `id-token-for-${params.get("code")}`;
    },
    ...overrides.idp,
  };
  const issuer: LoreTokenIssuer = overrides.issuer ?? {
    exchange: async (idToken) => ({
      token: `lore-token(${idToken})`,
      userId: "u1",
      userName: "Alice",
      expiresAt: NOW + 3600,
    }),
  };
  const sessions = createSessionStore({ now: () => NOW });
  const app = createAuthRoutes({
    idp,
    issuer,
    sessions,
    logins: createLoginStore({ now: () => NOW, ttlSeconds: 600 }),
    now: () => NOW,
    secureCookies: true,
  });
  return { app, sessions };
}

function cookieValue(res: Response): string | undefined {
  const header = res.headers.get("set-cookie") ?? "";
  return new RegExp(`${SESSION_COOKIE}=([^;]*)`).exec(header)?.[1];
}

async function logIn(app: ReturnType<typeof setup>["app"]) {
  await app.request("/auth/login");
  return app.request("/auth/callback?code=c1&state=state-1");
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /auth/login", () => {
  it("redirects to the identity provider", async () => {
    const res = await setup().app.request("/auth/login");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://idp.example/authorize?x=1",
    );
  });

  it("answers 502 when the identity provider is unreachable", async () => {
    const { app } = setup({
      idp: {
        startLogin: () => Promise.reject(new Error("discovery failed")),
      },
    });
    expect((await app.request("/auth/login")).status).toBe(502);
  });
});

describe("GET /auth/callback", () => {
  it("creates a session holding the exchanged Lore token", async () => {
    const { app, sessions } = setup();
    const res = await logIn(app);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Max-Age=3600/);
    expect(sessions.get(cookieValue(res) ?? "")).toEqual({
      token: "lore-token(id-token-for-c1)",
      userId: "u1",
      userName: "Alice",
      expiresAt: NOW + 3600,
    });
  });

  it("keeps a session for an hour when the issuer gives no future expiry", async () => {
    const { app, sessions } = setup({
      issuer: {
        exchange: async () => ({
          token: "t",
          userId: "u",
          userName: "n",
          expiresAt: 0,
        }),
      },
    });
    const res = await logIn(app);
    expect(sessions.get(cookieValue(res) ?? "")?.expiresAt).toBe(NOW + 3600);
  });

  it.each([
    [
      "an identity provider error",
      "/auth/callback?error=access_denied&state=state-1",
    ],
    ["a missing code", "/auth/callback?state=state-1"],
    ["an unknown state", "/auth/callback?code=c1&state=forged"],
  ])("fails the login on %s", async (_, path) => {
    const { app } = setup();
    await app.request("/auth/login");
    const res = await app.request(path);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/?login=failed");
    expect(cookieValue(res)).toBeUndefined();
  });

  it("does not accept the same state twice", async () => {
    const { app } = setup();
    await logIn(app);
    const res = await app.request("/auth/callback?code=c1&state=state-1");
    expect(res.headers.get("location")).toBe("/?login=failed");
  });

  it("fails the login when the token exchange fails", async () => {
    const { app } = setup({
      issuer: {
        exchange: () => Promise.reject(new Error("permission denied")),
      },
    });
    const res = await logIn(app);
    expect(res.headers.get("location")).toBe("/?login=failed");
    expect(cookieValue(res)).toBeUndefined();
  });
});

describe("GET /api/me", () => {
  it("answers 401 without a session", async () => {
    expect((await setup().app.request("/api/me")).status).toBe(401);
  });

  it("names the signed-in user", async () => {
    const { app } = setup();
    const id = cookieValue(await logIn(app));
    const res = await app.request("/api/me", {
      headers: { cookie: `${SESSION_COOKIE}=${id}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "u1", userName: "Alice" });
  });
});

describe("GET /auth/logout", () => {
  it("ends the session and clears the cookie", async () => {
    const { app, sessions } = setup();
    const id = cookieValue(await logIn(app)) ?? "";
    const res = await app.request("/auth/logout", {
      headers: { cookie: `${SESSION_COOKIE}=${id}` },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect(sessions.get(id)).toBeUndefined();
  });
});
