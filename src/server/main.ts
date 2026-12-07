import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig(process.env);
const server = serve(
  {
    fetch: createApp(config).fetch,
    hostname: config.hostname,
    port: config.port,
  },
  ({ address, port }) =>
    console.log(`lore-web listening on ${address}:${port}`),
);

// Containers stop with SIGTERM; without a handler Node would ignore it as PID 1.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
