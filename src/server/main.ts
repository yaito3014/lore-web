import { serve } from "@hono/node-server";
import { systemClock } from "#session";
import { composeApp } from "./compose.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig(process.env);
const server = serve(
  {
    fetch: composeApp(config, systemClock).fetch,
    hostname: config.hostname,
    port: config.port,
  },
  ({ address, port }) =>
    console.log(
      `lore-web listening on ${address}:${port}; client_id=${config.clientId}, issuer=${config.oidcIssuer.href}`,
    ),
);

// Containers stop with SIGTERM; without a handler Node would ignore it as PID 1.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
