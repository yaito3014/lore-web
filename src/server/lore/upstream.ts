import {
  Code,
  ConnectError,
  createContextKey,
  decodeBinaryHeader,
  encodeBinaryHeader,
  type HandlerContext,
} from "@connectrpc/connect";

/**
 * The request header naming the repository a repository-scoped call acts on,
 * as loreserver reads it.
 */
export const PARTITION_HEADER = "lore-partition-bin";

const REPOSITORY_ID_LENGTH = 16;

/**
 * Re-encodes the repository the browser names after checking it. loreserver
 * zero-pads or truncates an id of the wrong length, which could land a call on
 * the all-zero namespace-root partition holding the deployment's name table.
 */
function partitionHeader(ctx: HandlerContext): Record<string, string> {
  const value = ctx.requestHeader.get(PARTITION_HEADER);
  if (value === null) return {};
  let id: Uint8Array;
  try {
    id = decodeBinaryHeader(value);
  } catch {
    throw new ConnectError("malformed repository id", Code.InvalidArgument);
  }
  if (id.length !== REPOSITORY_ID_LENGTH || id.every((b) => b === 0)) {
    throw new ConnectError("invalid repository id", Code.InvalidArgument);
  }
  return { [PARTITION_HEADER]: encodeBinaryHeader(id) };
}

export const loreToken = createContextKey<string | undefined>(undefined, {
  description: "the caller's Lore token",
});

export interface UpstreamCallOptions {
  readonly headers: Record<string, string>;
  readonly signal: AbortSignal;
}

/**
 * Options for calling loreserver on behalf of the browser's caller: their
 * token and the repository they named. Throws before any call is made when
 * either is missing or invalid.
 */
export function callOptions(ctx: HandlerContext): UpstreamCallOptions {
  const token = ctx.values.get(loreToken);
  if (token === undefined) {
    throw new ConnectError("not signed in", Code.Unauthenticated);
  }
  return {
    headers: { authorization: `Bearer ${token}`, ...partitionHeader(ctx) },
    signal: ctx.signal,
  };
}
