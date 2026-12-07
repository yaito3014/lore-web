import * as client from "openid-client";
import type { IdentityProvider } from "./routes.ts";

export interface OidcOptions {
  readonly issuer: URL;
  /** A public client: PKCE binds the code to the login instead of a secret. */
  readonly clientId: string;
  readonly redirectUri: string;
}

export function createOidcProvider({
  issuer,
  clientId,
  redirectUri,
}: OidcOptions): IdentityProvider {
  // Discovered on first use and cached only on success, so a provider that
  // is down at startup does not keep the server from booting or recovering.
  let config: client.Configuration | undefined;
  const configuration = async () =>
    (config ??= await client.discovery(
      issuer,
      clientId,
      undefined,
      client.None(),
      issuer.protocol === "http:"
        ? { execute: [client.allowInsecureRequests] }
        : {},
    ));

  return {
    async startLogin() {
      const codeVerifier = client.randomPKCECodeVerifier();
      const state = client.randomState();
      const url = client.buildAuthorizationUrl(await configuration(), {
        redirect_uri: redirectUri,
        scope: "openid profile email",
        state,
        code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: "S256",
      });
      return { url, state, codeVerifier };
    },

    async finishLogin(callbackParams, { state, codeVerifier }) {
      // Behind the reverse proxy the request URL is the internal one, so the
      // callback URL is rebuilt from the registered redirect URI.
      const callbackUrl = new URL(redirectUri);
      callbackUrl.search = callbackParams.toString();
      const tokens = await client.authorizationCodeGrant(
        await configuration(),
        callbackUrl,
        {
          pkceCodeVerifier: codeVerifier,
          expectedState: state,
          idTokenExpected: true,
        },
      );
      if (tokens.id_token === undefined) {
        throw new Error("the identity provider returned no ID token");
      }
      return tokens.id_token;
    },
  };
}
