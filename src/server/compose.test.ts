import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UrcAuthApi } from "#gen/auth_api_pb.js";
import { composeApp } from "./compose.ts";
import { loadConfig } from "./config.ts";
import { startGrpcServer } from "./testing/grpc-server.ts";
import { startOidcIssuer } from "./testing/oidc-issuer.ts";

const clientId = "lore-web";
let idp: Awaited<ReturnType<typeof startOidcIssuer>>;
let backends: Awaited<ReturnType<typeof startGrpcServer>>;

beforeAll(async () => {
  idp = await startOidcIssuer({ clientId });
  backends = await startGrpcServer((router) => {
    router.service(UrcAuthApi, {
      exchangeExternalTokenForUserToken: ({ externalToken }) => ({
        userToken: {
          userToken: `lore-token-for:${externalToken.length > 0}`,
          expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
          userId: "alice",
          userName: "Alice",
        },
      }),
    });
  });
});
afterAll(async () => {
  await idp.close();
  await backends.close();
});

describe("composeApp", () => {
  it("signs in through the identity provider and kaguya-auth, and signs out", async () => {
    const app = composeApp(
      loadConfig({
        LORE_WEB_OIDC_ISSUER: idp.issuer,
        LORE_WEB_CLIENT_ID: clientId,
        LORE_WEB_REDIRECT_URI: "https://lore.example/auth/callback",
        LORE_WEB_AUTH_GRPC: backends.baseUrl,
        LORE_WEB_LORE_GRPC: backends.baseUrl,
      }),
      () => Math.floor(Date.now() / 1000),
    );

    const login = await app.request("/auth/login");
    const authorize = await fetch(login.headers.get("location") ?? "", {
      redirect: "manual",
    });
    const callbackUrl = new URL(authorize.headers.get("location") ?? "");
    expect(callbackUrl.origin + callbackUrl.pathname).toBe(
      "https://lore.example/auth/callback",
    );
    const callback = await app.request(
      callbackUrl.pathname + callbackUrl.search,
    );
    expect(callback.headers.get("location")).toBe("/");
    const cookie =
      (callback.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    const me = await app.request("/api/me", { headers: { cookie } });
    expect(await me.json()).toEqual({ userId: "alice", userName: "Alice" });

    await app.request("/auth/logout", { headers: { cookie } });
    expect((await app.request("/api/me", { headers: { cookie } })).status).toBe(
      401,
    );
  });
});
