import type { DescMethod, DescService } from "@bufbuild/protobuf";
import {
  createClient,
  createConnectRouter,
  createContextValues,
  type HandlerContext,
  type ServiceImpl,
  type Transport,
} from "@connectrpc/connect";
import {
  universalServerRequestFromFetch,
  universalServerResponseToFetch,
} from "@connectrpc/connect/protocol";
import { Hono } from "hono";
import { HistoryService } from "#gen/lore_web/v1/history_pb.js";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { RevisionService } from "#gen/lore/revision/v1/revision_pb.js";
import { currentSession, type SessionStore } from "#session";
import { historyImpl } from "./history.ts";
import {
  callOptions,
  loreToken,
  type UpstreamCallOptions,
} from "./upstream.ts";

export { PARTITION_HEADER } from "./upstream.ts";

/** Where the browser reaches the proxied Lore services. */
const LORE_API_PREFIX = "/api/lore";

/**
 * The Lore methods the browser may call. Bulk storage, replication and
 * administration stay unreachable from the browser even though loreserver
 * would authorize them per user.
 */
const ALLOWED: ReadonlyArray<readonly [DescService, readonly string[]]> = [
  [RepositoryService, ["repositoryList", "repositoryGet"]],
  [RevisionService, ["branchList", "branchGet"]],
];

type Call = (req: unknown, options: UpstreamCallOptions) => unknown;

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
 * Serves the allowed Lore methods, and lore-web's own HistoryService, to the
 * browser over the Connect protocol, calling loreserver as the signed-in user.
 */
export function createLoreProxy({ transport, sessions }: LoreProxyDeps): Hono {
  const router = createConnectRouter();
  for (const [service, methods] of ALLOWED) {
    router.service(service, forwardingImpl(service, methods, transport));
  }
  router.service(HistoryService, historyImpl(transport));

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
