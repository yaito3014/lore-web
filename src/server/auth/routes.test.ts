import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLoginStore, createSessionStore, SESSION_COOKIE } from "#session";
import {
  createAuthRoutes,
  LOGIN_COOKIE,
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

function setCookie(res: Response, name: string): string | undefined {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
}

function cookieValue(res: Response, name = SESSION_COOKIE): string | undefined {
  return /^[^=]+=([^;]*)/.exec(setCookie(res, name) ?? "")?.[1];
}

type App = ReturnType<typeof setup>["app"];

/** Starts a login and returns the Cookie header the browser sends back on the callback. */
async function startLogin(app: App): Promise<string> {
  const res = await app.request("/auth/login");
  return `${LOGIN_COOKIE}=${cookieValue(res, LOGIN_COOKIE)}`;
}

async function logIn(app: App) {
  const cookie = await startLogin(app);
  return app.request("/auth/callback?code=c1&state=state-1", {
    headers: { cookie },
  });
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

  it("binds the login to this browser with a cookie holding the state", async () => {
    const res = await setup().app.request("/auth/login");
    expect(cookieValue(res, LOGIN_COOKIE)).toBe("state-1");
    const cookie = setCookie(res, LOGIN_COOKIE) ?? "";
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/auth\/callback/);
  });
});

describe("GET /auth/callback", () => {
  it("creates a session holding the exchanged Lore token", async () => {
    const { app, sessions } = setup();
    const res = await logIn(app);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    const cookie = setCookie(res, SESSION_COOKIE) ?? "";
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=3600/);
    expect(setCookie(res, LOGIN_COOKIE)).toMatch(/Max-Age=0/);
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
    const cookie = await startLogin(app);
    const res = await app.request(path, { headers: { cookie } });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/?login=failed");
    expect(cookieValue(res)).toBeUndefined();
  });

  it("does not accept the same state twice", async () => {
    const { app } = setup();
    const cookie = await startLogin(app);
    const callback = "/auth/callback?code=c1&state=state-1";
    await app.request(callback, { headers: { cookie } });
    const res = await app.request(callback, { headers: { cookie } });
    expect(res.headers.get("location")).toBe("/?login=failed");
  });

  it("fails a callback from a browser that did not start the login", async () => {
    const { app } = setup();
    await startLogin(app);
    const res = await app.request("/auth/callback?code=c1&state=state-1");
    expect(res.headers.get("location")).toBe("/?login=failed");
    expect(cookieValue(res)).toBeUndefined();
  });

  it("fails a callback whose state is not the one this browser started", async () => {
    const { app } = setup();
    await startLogin(app);
    const res = await app.request("/auth/callback?code=c1&state=state-1", {
      headers: { cookie: `${LOGIN_COOKIE}=state-of-another-login` },
    });
    expect(res.headers.get("location")).toBe("/?login=failed");
    expect(cookieValue(res)).toBeUndefined();
  });

  it("leaves the login for its own browser after a foreign callback fails", async () => {
    const { app } = setup();
    const cookie = await startLogin(app);
    await app.request("/auth/callback?code=c1&state=state-1");
    const res = await app.request("/auth/callback?code=c1&state=state-1", {
      headers: { cookie },
    });
    expect(res.headers.get("location")).toBe("/");
    expect(cookieValue(res)).toBeDefined();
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
