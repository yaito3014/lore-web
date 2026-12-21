import { create } from "@bufbuild/protobuf";
import {
  Code,
  ConnectError,
  createClient,
  type ServiceImpl,
  type Transport,
} from "@connectrpc/connect";
import {
  BranchHistoryResponseSchema,
  type HistoryService,
} from "#gen/lore_web/v1/history_pb.js";
import { RevisionService } from "#gen/lore/revision/v1/revision_pb.js";
import type { Revision } from "#gen/lore/thin_client/v1/model_pb.js";
import { ThinClientService } from "#gen/lore/thin_client/v1/thin_client_pb.js";
import { callOptions } from "./upstream.ts";

/** RevisionInfo calls one page keeps in flight at once (a page holds up to 100). */
const REVISION_INFO_CONCURRENCY = 8;

/** Maps `items` through `f` in order, with at most `limit` calls running. */
async function mapConcurrently<T, R>(
  items: readonly T[],
  limit: number,
  f: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < items.length) {
      const i = next++;
      try {
        results[i] = await f(items[i] as T);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

export function historyImpl(
  transport: Transport,
): ServiceImpl<typeof HistoryService> {
  const revisions = createClient(RevisionService, transport);
  const thinClient = createClient(ThinClientService, transport);
  return {
    async branchHistory(req, ctx) {
      const options = callOptions(ctx);
      const page = await revisions.revisionList(req, options);
      const details = await mapConcurrently(
        page.items,
        REVISION_INFO_CONCURRENCY,
        async ({ signature }): Promise<Revision> => {
          const { revision } = await thinClient.revisionInfo(
            { query: { case: "signature", value: signature } },
            options,
          );
          if (!revision) {
            throw new ConnectError(
              "loreserver returned no revision",
              Code.Internal,
            );
          }
          return revision;
        },
      );
      return create(BranchHistoryResponseSchema, {
        revisions: details,
        ...(page.signatureForward && {
          signatureForward: page.signatureForward,
        }),
        ...(page.signatureBackward && {
          signatureBackward: page.signatureBackward,
        }),
      });
    },
  };
}
