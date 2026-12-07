import { createGrpcTransport } from "@connectrpc/connect-node";
import type { Hono } from "hono";
import {
  createAuthRoutes,
  createKaguyaAuthIssuer,
  createOidcProvider,
} from "#auth";
import { createLoreProxy } from "#lore";
import { createLoginStore, createSessionStore, type Clock } from "#session";
import { createApp } from "./app.ts";
import type { Config } from "./config.ts";

const LOGIN_TTL_SECONDS = 600;

/** Wires the concrete identity provider, kaguya-auth and loreserver clients. */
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
  const lore = createLoreProxy({
    transport: createGrpcTransport({ baseUrl: config.loreGrpc }),
    sessions,
  });
  return createApp({ staticDir: config.staticDir, routes: [auth, lore] });
}
