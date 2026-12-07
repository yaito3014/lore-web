import { createGrpcTransport } from "@connectrpc/connect-node";
import type { Hono } from "hono";
import {
  createAuthRoutes,
  createKaguyaAuthIssuer,
  createOidcProvider,
} from "#auth";
import { createLoginStore, createSessionStore, type Clock } from "#session";
import { createApp } from "./app.ts";
import type { Config } from "./config.ts";

const LOGIN_TTL_SECONDS = 600;

/** Wires the concrete identity provider and kaguya-auth client. */
export function composeApp(config: Config, now: Clock): Hono {
  const sessions = createSessionStore({ now });
  const auth = createAuthRoutes({
    idp: createOidcProvider({
      issuer: config.oidcIssuer,
      clientId: config.clientId,
      redirectUri: config.redirectUri,
    }),
    issuer: createKaguyaAuthIssuer({
      transport: createGrpcTransport({ baseUrl: config.authGrpc }),
    }),
    sessions,
    logins: createLoginStore({ now, ttlSeconds: LOGIN_TTL_SECONDS }),
    now,
    secureCookies: config.secureCookies,
  });
  return createApp({ staticDir: config.staticDir, routes: [auth] });
}
