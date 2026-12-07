import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";

// The backend's Lore proxy (src/server/lore) serves these under /api/lore.
const transport = createConnectTransport({ baseUrl: "/api/lore" });

export const repositoryService = createClient(RepositoryService, transport);
