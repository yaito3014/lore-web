import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

interface Grant {
  readonly codeChallenge: string;
  readonly redirectUri: string;
  readonly audience: string;
}

/** A minimal OIDC provider: discovery, JWKS, and the authorization code grant with PKCE. */
export async function startOidcIssuer({ clientId }: { clientId: string }) {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "k1",
    alg: "RS256",
    use: "sig",
  };
  const grants = new Map<string, Grant>();
  let issuer = "";

  /** Approves an authorization request as if the user signed in; returns its code. */
  function approve(
    authorizationUrl: URL,
    { audience = clientId } = {},
  ): string {
    const code = randomUUID();
    grants.set(code, {
      codeChallenge: authorizationUrl.searchParams.get("code_challenge") ?? "",
      redirectUri: authorizationUrl.searchParams.get("redirect_uri") ?? "",
      audience,
    });
    return code;
  }

  const app = new Hono();
  app.get("/.well-known/openid-configuration", (c) =>
    c.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    }),
  );
  app.get("/jwks", (c) => c.json({ keys: [jwk] }));
  // Signs the user straight in, as an identity provider with a live session does.
  app.get("/authorize", (c) => {
    const request = new URL(c.req.url);
    const callback = new URL(request.searchParams.get("redirect_uri") ?? "");
    callback.searchParams.set("code", approve(request));
    callback.searchParams.set("state", request.searchParams.get("state") ?? "");
    return c.redirect(callback.href, 302);
  });
  app.post("/token", async (c) => {
    const form = await c.req.parseBody();
    const grant = grants.get(String(form["code"]));
    grants.delete(String(form["code"]));
    const challenge = createHash("sha256")
      .update(String(form["code_verifier"]))
      .digest("base64url");
    if (
      grant === undefined ||
      form["grant_type"] !== "authorization_code" ||
      form["client_id"] !== clientId ||
      form["redirect_uri"] !== grant.redirectUri ||
      challenge !== grant.codeChallenge
    ) {
      return c.json({ error: "invalid_grant" }, 400);
    }
    const idToken = await new SignJWT({ email: "alice@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(issuer)
      .setAudience(grant.audience)
      .setSubject("alice")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    return c.json({
      access_token: "access",
      token_type: "Bearer",
      expires_in: 300,
      id_token: idToken,
    });
  });

  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    issuer,
    approve,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}
