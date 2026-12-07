import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startOidcIssuer } from "../testing/oidc-issuer.ts";
import { createOidcProvider } from "./oidc.ts";

const clientId = "lore-web";
const redirectUri = "https://lore.example/auth/callback";
let idp: Awaited<ReturnType<typeof startOidcIssuer>>;

beforeAll(async () => {
  idp = await startOidcIssuer({ clientId });
});
afterAll(() => idp.close());

const provider = () =>
  createOidcProvider({ issuer: new URL(idp.issuer), clientId, redirectUri });

function callback(code: string, state: string): URLSearchParams {
  return new URLSearchParams({ code, state });
}

describe("createOidcProvider", () => {
  it("starts an authorization code login with PKCE", async () => {
    const { url, state, codeVerifier } = await provider().startLogin();
    expect(url.origin + url.pathname).toBe(`${idp.issuer}/authorize`);
    const q = url.searchParams;
    expect(q.get("response_type")).toBe("code");
    expect(q.get("client_id")).toBe(clientId);
    expect(q.get("redirect_uri")).toBe(redirectUri);
    expect(q.get("scope")).toBe("openid profile email");
    expect(q.get("state")).toBe(state);
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toBe(
      createHash("sha256").update(codeVerifier).digest("base64url"),
    );
  });

  it("redeems the callback for the verified ID token", async () => {
    const p = provider();
    const login = await p.startLogin();
    const code = idp.approve(login.url);
    const idToken = await p.finishLogin(callback(code, login.state), login);
    const payload = JSON.parse(
      Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString(),
    );
    expect(payload).toMatchObject({
      iss: idp.issuer,
      aud: clientId,
      sub: "alice",
    });
  });

  it("rejects a callback whose state is not the login's", async () => {
    const p = provider();
    const login = await p.startLogin();
    const code = idp.approve(login.url);
    await expect(
      p.finishLogin(callback(code, "other-state"), login),
    ).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/"state"/) },
    });
  });

  it("rejects an ID token minted for another client", async () => {
    const p = provider();
    const login = await p.startLogin();
    const code = idp.approve(login.url, { audience: "someone-else" });
    await expect(
      p.finishLogin(callback(code, login.state), login),
    ).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/"aud"/) },
    });
  });

  it("fails to start while the provider is unreachable", async () => {
    const unreachable = createOidcProvider({
      issuer: new URL("http://127.0.0.1:1"),
      clientId,
      redirectUri,
    });
    await expect(unreachable.startLogin()).rejects.toThrow();
  });
});
