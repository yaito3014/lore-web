import { queryOptions } from "@tanstack/react-query";
import type { Branch, Repository } from "#gen/lore/model/v1/model_pb.js";
import { hex } from "./hex.ts";
import {
  historyService,
  inRepository,
  repositoryService,
  revisionService,
} from "./lore.ts";

export const repositoryQuery = (name: string) =>
  queryOptions({
    queryKey: ["repository", name],
    queryFn: async (): Promise<Repository> => {
      const { repository } = await repositoryService.repositoryGet({
        query: { case: "name", value: name },
      });
      if (!repository) throw new Error(`loreserver returned no ${name}`);
      return repository;
    },
  });

export const branchQuery = (repository: Repository, name: string) =>
  queryOptions({
    queryKey: ["branch", hex(repository.id), name],
    queryFn: async (): Promise<Branch> => {
      const { branch } = await revisionService.branchGet(
        { query: { case: "name", value: name } },
        inRepository(repository.id),
      );
      if (!branch) throw new Error(`loreserver returned no ${name}`);
      return branch;
    },
  });

/** A page of `branch`'s history, from its tip or from a page cursor. */
export const historyQuery = (
  repository: Repository,
  branch: Branch,
  from: Uint8Array | undefined,
) =>
  queryOptions({
    queryKey: [
      "history",
      hex(repository.id),
      hex(branch.id),
      from === undefined ? "tip" : hex(from),
    ],
    queryFn: () =>
      historyService.branchHistory(
        {
          start:
            from === undefined
              ? {
                  case: "identifier",
                  value: { branchId: branch.id, number: 0n },
                }
              : { case: "signature", value: from },
        },
        inRepository(repository.id),
      ),
  });
