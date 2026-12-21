import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Branch, Repository } from "#gen/lore/model/v1/model_pb.js";
import { hex } from "./hex.ts";
import { LoadError } from "./LoadError.tsx";
import { inRepository, revisionService } from "./lore.ts";
import { repositoryQuery } from "./queries.ts";
import { joinRepositoryName, type RepositoryPath } from "./repository-name.ts";

async function listBranches(repositoryId: Uint8Array): Promise<Branch[]> {
  const branches: Branch[] = [];
  for await (const { branch } of revisionService.branchList(
    {},
    inRepository(repositoryId),
  )) {
    if (branch) branches.push(branch);
  }
  return branches.sort((a, b) => a.name.localeCompare(b.name));
}

function BranchList({
  path,
  repository,
}: {
  path: RepositoryPath;
  repository: Repository;
}) {
  const id = hex(repository.id);
  const branches = useQuery({
    queryKey: ["branches", id],
    queryFn: () => listBranches(repository.id),
  });

  if (branches.isPending) return <p className="muted">Loading…</p>;
  if (branches.isError) {
    return <LoadError error={branches.error} what="branches" />;
  }
  if (branches.data.length === 0) {
    return <p className="muted">This repository has no branches yet.</p>;
  }
  return (
    <ul className="cards">
      {branches.data.map((branch) => {
        const latest = hex(branch.latest);
        return (
          <li key={hex(branch.id)}>
            <div className="name">
              <Link
                to="/$owner/$repo/history/$"
                params={{ ...path, _splat: branch.name }}
              >
                {branch.name}
              </Link>
              {branch.name === repository.defaultBranchName && (
                <span className="badge">default</span>
              )}
            </div>
            <div className="meta">
              <span title={latest}>{latest.slice(0, 12)}</span>
              {branch.creator && ` · ${branch.creator}`}
              {` · ${new Date(Number(branch.created)).toLocaleString()}`}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function RepositoryPage({ path }: { path: RepositoryPath }) {
  const name = joinRepositoryName(path);
  const repository = useQuery(repositoryQuery(name));

  let body;
  if (repository.isPending) {
    body = <p className="muted">Loading…</p>;
  } else if (repository.isError) {
    body = <LoadError error={repository.error} what="repository" />;
  } else {
    body = (
      <>
        {repository.data.description && <p>{repository.data.description}</p>}
        <h2>Branches</h2>
        <BranchList path={path} repository={repository.data} />
      </>
    );
  }
  return (
    <>
      <h2 className="page-title">{name}</h2>
      {body}
    </>
  );
}
