import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

let staticDir: string;

beforeAll(async () => {
  staticDir = await mkdtemp(join(tmpdir(), "lore-web-static-"));
  await writeFile(join(staticDir, "index.html"), "<p>spa</p>");
  await writeFile(join(staticDir, "app.js"), "console.log(1)");
});

afterAll(async () => {
  await rm(staticDir, { recursive: true, force: true });
});

describe("createApp", () => {
  it("answers the health check", async () => {
    const res = await createApp({ staticDir, routes: [] }).request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  it("serves static assets", async () => {
    const res = await createApp({ staticDir, routes: [] }).request("/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log(1)");
  });

  it("serves the SPA shell for client-side routes", async () => {
    const res = await createApp({ staticDir, routes: [] }).request(
      "/repos/abc/tree",
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<p>spa</p>");
  });

  it("serves mounted routes under the server-owned prefixes", async () => {
    const routes = new Hono().get("/api/thing", (c) => c.text("thing"));
    const res = await createApp({ staticDir, routes: [routes] }).request(
      "/api/thing",
    );
    expect(await res.text()).toBe("thing");
  });

  it.each(["/api/nope", "/auth/nope"])(
    "does not answer unknown server path %s with the SPA shell",
    async (path) => {
      const res = await createApp({ staticDir, routes: [] }).request(path);
      expect(res.status).toBe(404);
    },
  );
});
