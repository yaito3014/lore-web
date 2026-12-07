import { createClient, encodeBinaryHeader } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { RevisionService } from "#gen/lore/revision/v1/revision_pb.js";

// The backend's Lore proxy (src/server/lore) serves these under /api/lore.
const transport = createConnectTransport({ baseUrl: "/api/lore" });

export const repositoryService = createClient(RepositoryService, transport);
export const revisionService = createClient(RevisionService, transport);

/**
 * Call options naming the repository a repository-scoped call acts on, in the
 * request header loreserver reads it from.
 */
export function inRepository(id: Uint8Array): {
  headers: Record<string, string>;
} {
  return { headers: { "lore-partition-bin": encodeBinaryHeader(id) } };
}
