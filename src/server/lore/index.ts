import type { DescMethod, DescService } from "@bufbuild/protobuf";
import {
  Code,
  ConnectError,
  createClient,
  createConnectRouter,
  createContextKey,
  createContextValues,
  decodeBinaryHeader,
  encodeBinaryHeader,
  type HandlerContext,
  type ServiceImpl,
  type Transport,
} from "@connectrpc/connect";
import {
  universalServerRequestFromFetch,
  universalServerResponseToFetch,
} from "@connectrpc/connect/protocol";
import { Hono } from "hono";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { RevisionService } from "#gen/lore/revision/v1/revision_pb.js";
import { currentSession, type SessionStore } from "#session";

/** Where the browser reaches the proxied Lore services. */
const LORE_API_PREFIX = "/api/lore";

/**
 * The Lore methods the browser may call. Bulk storage, replication and
 * administration stay unreachable from the browser even though loreserver
 * would authorize them per user.
 */
const ALLOWED: ReadonlyArray<readonly [DescService, readonly string[]]> = [
  [RepositoryService, ["repositoryList", "repositoryGet"]],
  [RevisionService, ["branchList"]],
];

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

const loreToken = createContextKey<string | undefined>(undefined, {
  description: "the caller's Lore token",
});

function callOptions(ctx: HandlerContext) {
  const token = ctx.values.get(loreToken);
  if (token === undefined) {
    throw new ConnectError("not signed in", Code.Unauthenticated);
  }
  return {
    headers: { authorization: `Bearer ${token}`, ...partitionHeader(ctx) },
    signal: ctx.signal,
  };
}

type Call = (req: unknown, options: ReturnType<typeof callOptions>) => unknown;

function forwardingImpl(
  service: DescService,
  methods: readonly string[],
  transport: Transport,
): Partial<ServiceImpl<DescService>> {
  const client = createClient(service, transport) as unknown as Record<
    string,
    Call
  >;
  const impl: Record<string, unknown> = {};
  for (const name of methods) {
    const method: DescMethod | undefined = service.method[name];
    const call = client[name];
    if (method === undefined || call === undefined) {
      throw new Error(`${service.typeName} has no method ${name}`);
    }
    switch (method.methodKind) {
      case "unary":
        impl[name] = (req: unknown, ctx: HandlerContext) =>
          call(req, callOptions(ctx));
        break;
      case "server_streaming":
        impl[name] = async function* (req: unknown, ctx: HandlerContext) {
          yield* call(req, callOptions(ctx)) as AsyncIterable<unknown>;
        };
        break;
      default:
        // Browsers cannot stream requests, so the Connect protocol offers them
        // only unary and server-streaming calls.
        throw new Error(
          `${service.typeName}.${method.name} is ${method.methodKind}`,
        );
    }
  }
  return impl as Partial<ServiceImpl<DescService>>;
}

export interface LoreProxyDeps {
  /** The connection to loreserver's gRPC endpoint. */
  readonly transport: Transport;
  readonly sessions: SessionStore;
}

/**
 * Serves the allowed Lore methods to the browser over the Connect protocol,
 * forwarding each call to loreserver as the signed-in user.
 */
export function createLoreProxy({ transport, sessions }: LoreProxyDeps): Hono {
  const router = createConnectRouter();
  for (const [service, methods] of ALLOWED) {
    router.service(service, forwardingImpl(service, methods, transport));
  }

  const app = new Hono();
  for (const handler of router.handlers) {
    app.post(LORE_API_PREFIX + handler.requestPath, async (c) => {
      const request = universalServerRequestFromFetch(c.req.raw, {});
      const response = await handler({
        ...request,
        contextValues: createContextValues().set(
          loreToken,
          currentSession(c, sessions)?.token,
        ),
      });
      return universalServerResponseToFetch(response);
    });
  }
  return app;
}
