import { createClient, type Transport } from "@connectrpc/connect";
import { UrcAuthApi } from "#gen/auth_api_pb.js";
import type { LoreTokenIssuer } from "./routes.ts";

/**
 * kaguya-auth implements Lore's UrcAuthApi and verifies the ID token against
 * the identity provider itself.
 */
export function createKaguyaAuthIssuer({
  transport,
}: {
  transport: Transport;
}): LoreTokenIssuer {
  const client = createClient(UrcAuthApi, transport);
  return {
    async exchange(idToken) {
      const { userToken } = await client.exchangeExternalTokenForUserToken({
        externalToken: idToken,
        tokenType: "external",
      });
      if (!userToken?.userToken) {
        throw new Error("kaguya-auth returned no user token");
      }
      return {
        token: userToken.userToken,
        userId: userToken.userId,
        userName: userToken.userName,
        expiresAt: Number(userToken.expiresAt),
      };
    },
  };
}
