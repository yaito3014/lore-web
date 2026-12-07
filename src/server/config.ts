export interface Config {
  readonly hostname: string;
  readonly port: number;
  readonly staticDir: string;
  readonly oidcIssuer: URL;
  readonly clientId: string;
  /** The callback URL registered at the identity provider. */
  readonly redirectUri: string;
  readonly secureCookies: boolean;
  /** kaguya-auth's gRPC endpoint (UrcAuthApi). */
  readonly authGrpc: string;
  /** loreserver's gRPC endpoint. */
  readonly loreGrpc: string;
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

function required(env: Env, name: string): string {
  const value = env[name];
  if (value === undefined || value === "")
    throw new Error(`${name} is required`);
  return value;
}

function url(env: Env, name: string): URL {
  const value = required(env, name);
  if (!URL.canParse(value))
    throw new Error(`${name} must be a URL, got "${value}"`);
  return new URL(value);
}

export function loadConfig(env: Env): Config {
  const redirectUri = url(env, "LORE_WEB_REDIRECT_URI");
  return {
    ...parseListen(env["LORE_WEB_LISTEN"] ?? "0.0.0.0:8090"),
    staticDir: env["LORE_WEB_STATIC_DIR"] ?? "dist/web",
    oidcIssuer: url(env, "LORE_WEB_OIDC_ISSUER"),
    clientId: required(env, "LORE_WEB_CLIENT_ID"),
    redirectUri: redirectUri.href,
    secureCookies: redirectUri.protocol === "https:",
    authGrpc: env["LORE_WEB_AUTH_GRPC"] ?? "http://auth:8080",
    loreGrpc: env["LORE_WEB_LORE_GRPC"] ?? "http://lore:41337",
  };
}
