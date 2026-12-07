import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";

export const SESSION_COOKIE = "lore_web_session";

/** Seconds since the epoch. */
export type Clock = () => number;

export const systemClock: Clock = () => Math.floor(Date.now() / 1000);

export interface Session {
  /** The user's Lore token, sent to loreserver as the bearer. */
  readonly token: string;
  readonly userId: string;
  readonly userName: string;
  /** Seconds since the epoch. */
  readonly expiresAt: number;
}

export interface SessionStore {
  /** Stores the session and returns its id, the value of the session cookie. */
  create(session: Session): string;
  get(id: string): Session | undefined;
  remove(id: string): void;
}

function randomId(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * In-memory: sessions end when the process restarts, and the server must run
 * as a single replica.
 */
export function createSessionStore({ now }: { now: Clock }): SessionStore {
  const sessions = new Map<string, Session>();
  const prune = () => {
    for (const [id, s] of sessions)
      if (s.expiresAt <= now()) sessions.delete(id);
  };
  return {
    create(session) {
      prune();
      const id = randomId();
      sessions.set(id, session);
      return id;
    },
    get(id) {
      const s = sessions.get(id);
      return s && s.expiresAt > now() ? s : undefined;
    },
    remove(id) {
      sessions.delete(id);
    },
  };
}

/** The live session the request's cookie names, if any. */
export function currentSession(
  c: Context,
  sessions: SessionStore,
): Session | undefined {
  const id = getCookie(c, SESSION_COOKIE);
  return id === undefined ? undefined : sessions.get(id);
}

export interface PendingLogin {
  readonly codeVerifier: string;
}

/** Logins between the redirect to the identity provider and its callback. */
export interface LoginStore {
  start(state: string, login: PendingLogin): void;
  /** Returns the login for `state` once; later calls return undefined. */
  take(state: string): PendingLogin | undefined;
}

export function createLoginStore({
  now,
  ttlSeconds,
}: {
  now: Clock;
  ttlSeconds: number;
}): LoginStore {
  const pending = new Map<string, PendingLogin & { expiresAt: number }>();
  return {
    start(state, login) {
      for (const [s, p] of pending) if (p.expiresAt <= now()) pending.delete(s);
      pending.set(state, { ...login, expiresAt: now() + ttlSeconds });
    },
    take(state) {
      const p = pending.get(state);
      pending.delete(state);
      return p && p.expiresAt > now()
        ? { codeVerifier: p.codeVerifier }
        : undefined;
    },
  };
}
