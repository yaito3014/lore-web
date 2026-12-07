import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  currentSession,
  SESSION_COOKIE,
  type Clock,
  type LoginStore,
  type PendingLogin,
  type SessionStore,
} from "#session";

/** The OIDC provider users sign in at (authorization code flow with PKCE). */
export interface IdentityProvider {
  startLogin(): Promise<{ url: URL; state: string; codeVerifier: string }>;
  /** Redeems the callback's code and returns the verified ID token. */
  finishLogin(
    callbackParams: URLSearchParams,
    login: PendingLogin & { state: string },
  ): Promise<string>;
}

/** Turns an OIDC ID token into the user's Lore token. */
export interface LoreTokenIssuer {
  exchange(idToken: string): Promise<{
    token: string;
    userId: string;
    userName: string;
    /** Seconds since the epoch; not in the future when the issuer sets none. */
    expiresAt: number;
  }>;
}

export interface AuthRoutesDeps {
  readonly idp: IdentityProvider;
  readonly issuer: LoreTokenIssuer;
  readonly sessions: SessionStore;
  readonly logins: LoginStore;
  readonly now: Clock;
  /** Mark the session cookie Secure; false only for plain-HTTP development. */
  readonly secureCookies: boolean;
}

const FALLBACK_SESSION_SECONDS = 3600;

/**
 * Holds the state of the login this browser started. The callback must present
 * it, so a callback URL from someone else's login cannot sign this browser in
 * (RFC 6749 section 10.12).
 */
export const LOGIN_COOKIE = "lore_web_login";
const LOGIN_COOKIE_PATH = "/auth/callback";

export function createAuthRoutes({
  idp,
  issuer,
  sessions,
  logins,
  now,
  secureCookies,
}: AuthRoutesDeps): Hono {
  const app = new Hono();
  const loginFailed = "/?login=failed";

  app.get("/auth/login", async (c) => {
    try {
      const { url, state, codeVerifier } = await idp.startLogin();
      logins.start(state, { codeVerifier });
      setCookie(c, LOGIN_COOKIE, state, {
        httpOnly: true,
        secure: secureCookies,
        sameSite: "Lax",
        path: LOGIN_COOKIE_PATH,
      });
      return c.redirect(url.href, 303);
    } catch (e) {
      console.error("login:", e);
      return c.text("login unavailable", 502);
    }
  });

  app.get("/auth/callback", async (c) => {
    const params = new URL(c.req.url).searchParams;
    const error = params.get("error");
    const state = params.get("state");
    if (error !== null || state === null || params.get("code") === null) {
      if (error !== null)
        console.error("callback: identity provider error:", error);
      return c.redirect(loginFailed, 303);
    }
    // Checked before the login is taken, so a foreign callback cannot use up
    // the login of the browser that started it.
    if (getCookie(c, LOGIN_COOKIE) !== state) {
      console.error("callback: state does not match this browser's login");
      return c.redirect(loginFailed, 303);
    }
    deleteCookie(c, LOGIN_COOKIE, {
      path: LOGIN_COOKIE_PATH,
      secure: secureCookies,
    });
    const login = logins.take(state);
    if (login === undefined) {
      console.error("callback: unknown or expired state");
      return c.redirect(loginFailed, 303);
    }
    try {
      const idToken = await idp.finishLogin(params, { ...login, state });
      const issued = await issuer.exchange(idToken);
      const expiresAt =
        issued.expiresAt > now()
          ? issued.expiresAt
          : now() + FALLBACK_SESSION_SECONDS;
      const id = sessions.create({ ...issued, expiresAt });
      setCookie(c, SESSION_COOKIE, id, {
        httpOnly: true,
        secure: secureCookies,
        sameSite: "Lax",
        path: "/",
        maxAge: expiresAt - now(),
      });
      return c.redirect("/", 303);
    } catch (e) {
      console.error("callback:", e);
      return c.redirect(loginFailed, 303);
    }
  });

  app.get("/auth/logout", (c) => {
    const id = getCookie(c, SESSION_COOKIE);
    if (id !== undefined) sessions.remove(id);
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: secureCookies });
    return c.redirect("/", 303);
  });

  app.get("/api/me", (c) => {
    const session = currentSession(c, sessions);
    if (session === undefined) return c.text("not signed in", 401);
    return c.json({ userId: session.userId, userName: session.userName });
  });

  return app;
}
