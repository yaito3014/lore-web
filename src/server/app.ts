import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";

export interface AppOptions {
  /** Directory holding the built SPA (index.html and its assets). */
  readonly staticDir: string;
  /** Route groups for /api/* and /auth/*, mounted ahead of the SPA. */
  readonly routes: readonly Hono[];
}

export function createApp({ staticDir, routes }: AppOptions): Hono {
  const app = new Hono();

  app.get("/healthz", (c) => c.text("ok"));
  for (const r of routes) app.route("/", r);

  // Server-owned prefixes 404 instead of falling through to the SPA shell,
  // so a client calling a missing endpoint sees an error rather than HTML.
  app.all("/api/*", (c) => c.notFound());
  app.all("/auth/*", (c) => c.notFound());

  app.use("*", serveStatic({ root: staticDir }));
  app.get("*", serveStatic({ root: staticDir, path: "index.html" }));

  return app;
}
