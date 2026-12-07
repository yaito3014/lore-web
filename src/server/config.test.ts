import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

describe("loadConfig", () => {
  it("defaults to kaguya's port and the Vite build output", () => {
    expect(loadConfig({})).toEqual({
      hostname: "0.0.0.0",
      port: 8090,
      staticDir: "dist/web",
    });
  });

  it("reads LORE_WEB_LISTEN and LORE_WEB_STATIC_DIR", () => {
    expect(
      loadConfig({
        LORE_WEB_LISTEN: "127.0.0.1:9000",
        LORE_WEB_STATIC_DIR: "/app/static",
      }),
    ).toEqual({ hostname: "127.0.0.1", port: 9000, staticDir: "/app/static" });
  });

  it("accepts a bracketed IPv6 address", () => {
    expect(loadConfig({ LORE_WEB_LISTEN: "[::]:8090" })).toMatchObject({
      hostname: "::",
      port: 8090,
    });
  });

  it.each(["8090", "0.0.0.0:", "0.0.0.0:http", "0.0.0.0:70000"])(
    "rejects LORE_WEB_LISTEN=%s",
    (listen) => {
      expect(() => loadConfig({ LORE_WEB_LISTEN: listen })).toThrow(
        /LORE_WEB_LISTEN/,
      );
    },
  );
});
