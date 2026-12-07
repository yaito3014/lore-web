import { Code, ConnectError } from "@connectrpc/connect";
import { useQuery } from "@tanstack/react-query";
import type { Repository } from "#gen/lore/model/v1/model_pb.js";
import { hex } from "./hex.ts";
import { repositoryService } from "./lore.ts";

async function listRepositories(): Promise<Repository[]> {
  const repos: Repository[] = [];
  for await (const { repository } of repositoryService.repositoryList({})) {
    if (repository) repos.push(repository);
  }
  return repos;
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
    body =
      ConnectError.from(repos.error).code === Code.Unauthenticated ? (
        <p className="error">
          Your session has ended. <a href="/auth/login">Sign in again</a>.
        </p>
      ) : (
        <p className="error">Could not load repositories.</p>
      );
  } else if (repos.data.length === 0) {
    body = <p className="muted">You have access to no repositories yet.</p>;
  } else {
    body = (
      <ul className="repos">
        {repos.data.map((repo) => {
          const id = hex(repo.id);
          return (
            <li key={id}>
              <div className="name">{repo.name}</div>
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
