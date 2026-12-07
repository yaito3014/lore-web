import { create } from "@bufbuild/protobuf";
import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UrcAuthApi } from "#gen/auth_api_pb.js";
import { RepositorySchema } from "#gen/lore/model/v1/model_pb.js";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { composeApp } from "./compose.ts";
import { loadConfig } from "./config.ts";
import { startGrpcServer } from "./testing/grpc-server.ts";
import { startOidcIssuer } from "./testing/oidc-issuer.ts";

const clientId = "lore-web";
let idp: Awaited<ReturnType<typeof startOidcIssuer>>;
let backends: Awaited<ReturnType<typeof startGrpcServer>>;

beforeAll(async () => {
  idp = await startOidcIssuer({ clientId });
  // kaguya-auth and loreserver, both on one fake gRPC server.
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
    router.service(RepositoryService, {
      async *repositoryList(_, ctx) {
        if (
          ctx.requestHeader.get("authorization") ===
          "Bearer lore-token-for:true"
        ) {
          yield { repository: create(RepositorySchema, { name: "alpha" }) };
        }
      },
    });
  });
});
afterAll(async () => {
  await idp.close();
  await backends.close();
});

describe("composeApp", () => {
  it("signs in, lists repositories as the user, and signs out", async () => {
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
    // Cookies as a browser would send them back.
    const cookieFrom = (res: Response, name: string) =>
      res.headers
        .getSetCookie()
        .find((c) => c.startsWith(`${name}=`))
        ?.split(";")[0] ?? "";
    const callback = await app.request(
      callbackUrl.pathname + callbackUrl.search,
      { headers: { cookie: cookieFrom(login, "lore_web_login") } },
    );
    expect(callback.headers.get("location")).toBe("/");
    const cookie = cookieFrom(callback, "lore_web_session");

    const me = await app.request("/api/me", { headers: { cookie } });
    expect(await me.json()).toEqual({ userId: "alice", userName: "Alice" });

    const lore = createClient(
      RepositoryService,
      createConnectTransport({
        baseUrl: "https://lore.example/api/lore",
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          headers.set("cookie", cookie);
          return Promise.resolve(
            app.request(String(input), { ...init, headers }),
          );
        },
      }),
    );
    const names: string[] = [];
    for await (const { repository } of lore.repositoryList({})) {
      names.push(repository?.name ?? "");
    }
    expect(names).toEqual(["alpha"]);

    await app.request("/auth/logout", { headers: { cookie } });
    expect((await app.request("/api/me", { headers: { cookie } })).status).toBe(
      401,
    );
  });
});
