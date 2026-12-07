import { Code, ConnectError } from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { afterEach, describe, expect, it } from "vitest";
import { UrcAuthApi } from "#gen/auth_api_pb.js";
import { startGrpcServer } from "../testing/grpc-server.ts";
import { createKaguyaAuthIssuer } from "./kaguya-auth.ts";

let close: (() => Promise<void>) | undefined;
afterEach(() => close?.());

async function issuerAgainst(exchange: Parameters<typeof startGrpcServer>[0]) {
  const server = await startGrpcServer(exchange);
  close = server.close;
  return createKaguyaAuthIssuer({
    transport: createGrpcTransport({ baseUrl: server.baseUrl }),
  });
}

describe("createKaguyaAuthIssuer", () => {
  it("exchanges the ID token as an external token for the user's Lore token", async () => {
    const issuer = await issuerAgainst((router) =>
      router.service(UrcAuthApi, {
        exchangeExternalTokenForUserToken: (req) => {
          expect(req.externalToken).toBe("id-token");
          expect(req.tokenType).toBe("external");
          return {
            userToken: {
              userToken: "lore-token",
              expiresAt: 5000n,
              userId: "u1",
              userName: "Alice",
            },
          };
        },
      }),
    );
    expect(await issuer.exchange("id-token")).toEqual({
      token: "lore-token",
      userId: "u1",
      userName: "Alice",
      expiresAt: 5000,
    });
  });

  it.each([
    ["no user token", {}],
    ["an empty user token", { userToken: { userToken: "" } }],
  ])("rejects a response with %s", async (_, response) => {
    const issuer = await issuerAgainst((router) =>
      router.service(UrcAuthApi, {
        exchangeExternalTokenForUserToken: () => response,
      }),
    );
    await expect(issuer.exchange("id-token")).rejects.toThrow(/no user token/);
  });

  it("passes the service's refusal on", async () => {
    const issuer = await issuerAgainst((router) =>
      router.service(UrcAuthApi, {
        exchangeExternalTokenForUserToken: () => {
          throw new ConnectError("no such user", Code.PermissionDenied);
        },
      }),
    );
    await expect(issuer.exchange("id-token")).rejects.toThrow(/no such user/);
  });
});
