import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Repository } from "#gen/lore/model/v1/model_pb.js";
import { hex } from "./hex.ts";
import { LoadError } from "./LoadError.tsx";
import { repositoryService } from "./lore.ts";
import { splitRepositoryName } from "./repository-name.ts";

async function listRepositories(): Promise<Repository[]> {
  const repos: Repository[] = [];
  for await (const { repository } of repositoryService.repositoryList({})) {
    if (repository) repos.push(repository);
  }
  return repos;
}

function RepoName({ name }: { name: string }) {
  const path = splitRepositoryName(name);
  if (path === undefined) return name;
  return (
    <Link to="/$owner/$repo" params={path}>
      {name}
    </Link>
  );
}

export function RepoList() {
  const repos = useQuery({
    queryKey: ["repositories"],
    queryFn: listRepositories,
  });

  let body;
  if (repos.isPending) {
    body = <p className="muted">Loading…</p>;
  } else if (repos.isError) {
    body = <LoadError error={repos.error} what="repositories" />;
  } else if (repos.data.length === 0) {
    body = <p className="muted">You have access to no repositories yet.</p>;
  } else {
    body = (
      <ul className="cards">
        {repos.data.map((repo) => {
          const id = hex(repo.id);
          return (
            <li key={id}>
              <div className="name">
                <RepoName name={repo.name} />
              </div>
              {repo.description && (
                <div className="desc">{repo.description}</div>
              )}
              <div className="meta">
                {id}
                {repo.defaultBranchName && ` · ${repo.defaultBranchName}`}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <>
      <h2>Repositories</h2>
      {body}
    </>
  );
}
