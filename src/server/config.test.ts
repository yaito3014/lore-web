import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

const required = {
  LORE_WEB_OIDC_ISSUER: "https://idp.example/application/o/lore/",
  LORE_WEB_CLIENT_ID: "lore",
  LORE_WEB_REDIRECT_URI: "https://lore.example/auth/callback",
};

describe("loadConfig", () => {
  it("defaults to kaguya's port, service names and the Vite build output", () => {
    expect(loadConfig(required)).toEqual({
      hostname: "0.0.0.0",
      port: 8090,
      staticDir: "dist/web",
      oidcIssuer: new URL("https://idp.example/application/o/lore/"),
      clientId: "lore",
      redirectUri: "https://lore.example/auth/callback",
      secureCookies: true,
      authGrpc: "http://auth:8080",
      loreGrpc: "http://lore:41337",
    });
  });

  it("reads every variable", () => {
    expect(
      loadConfig({
        ...required,
        LORE_WEB_LISTEN: "127.0.0.1:9000",
        LORE_WEB_STATIC_DIR: "/app/static",
        LORE_WEB_AUTH_GRPC: "http://127.0.0.1:8080",
        LORE_WEB_LORE_GRPC: "http://127.0.0.1:41337",
      }),
    ).toMatchObject({
      hostname: "127.0.0.1",
      port: 9000,
      staticDir: "/app/static",
      authGrpc: "http://127.0.0.1:8080",
      loreGrpc: "http://127.0.0.1:41337",
    });
  });

  it("drops Secure from the cookie only for a plain-HTTP redirect URI", () => {
    expect(
      loadConfig({
        ...required,
        LORE_WEB_REDIRECT_URI: "http://localhost:5173/auth/callback",
      }).secureCookies,
    ).toBe(false);
  });

  it.each(Object.keys(required))("requires %s", (name) => {
    expect(() => loadConfig({ ...required, [name]: undefined })).toThrow(name);
  });

  it.each(["LORE_WEB_OIDC_ISSUER", "LORE_WEB_REDIRECT_URI"])(
    "rejects a %s that is not a URL",
    (name) => {
      expect(() => loadConfig({ ...required, [name]: "not a url" })).toThrow(
        name,
      );
    },
  );

  it("accepts a bracketed IPv6 address", () => {
    expect(
      loadConfig({ ...required, LORE_WEB_LISTEN: "[::]:8090" }),
    ).toMatchObject({
      hostname: "::",
      port: 8090,
    });
  });

  it.each(["8090", "0.0.0.0:", "0.0.0.0:http", "0.0.0.0:70000"])(
    "rejects LORE_WEB_LISTEN=%s",
    (listen) => {
      expect(() =>
        loadConfig({ ...required, LORE_WEB_LISTEN: listen }),
      ).toThrow(/LORE_WEB_LISTEN/);
    },
  );
});
