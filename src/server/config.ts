export interface Config {
  readonly hostname: string;
  readonly port: number;
  readonly staticDir: string;
}

type Env = Readonly<Record<string, string | undefined>>;

function parseListen(listen: string): { hostname: string; port: number } {
  const match = /^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(listen);
  const port = Number(match?.[3]);
  if (!match || port > 65535) {
    throw new Error(
      `LORE_WEB_LISTEN must be <host>:<port> or [<ipv6>]:<port>, got "${listen}"`,
    );
  }
  return { hostname: match[1] ?? match[2] ?? "", port };
}

export function loadConfig(env: Env): Config {
  return {
    ...parseListen(env["LORE_WEB_LISTEN"] ?? "0.0.0.0:8090"),
    staticDir: env["LORE_WEB_STATIC_DIR"] ?? "dist/web",
  };
}
