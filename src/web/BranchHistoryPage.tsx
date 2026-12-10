import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Branch, Repository } from "#gen/lore/model/v1/model_pb.js";
import { fromHex, hex } from "./hex.ts";
import { LoadError } from "./LoadError.tsx";
import { branchQuery, historyQuery, repositoryQuery } from "./queries.ts";
import { joinRepositoryName, type RepositoryPath } from "./repository-name.ts";

interface HistoryProps {
  path: RepositoryPath;
  repository: Repository;
  branch: Branch;
  from: Uint8Array | undefined;
}

function History({ path, repository, branch, from }: HistoryProps) {
  const history = useQuery(historyQuery(repository, branch, from));

  if (history.isPending) return <p className="muted">Loading…</p>;
  if (history.isError) {
    return <LoadError error={history.error} what="history" />;
  }
  const { revisions, signatureForward, signatureBackward } = history.data;
  const pageLink = (cursor: Uint8Array | undefined, label: string) => (
    <Link
      to="/$owner/$repo/history/$"
      params={{ ...path, _splat: branch.name }}
      search={cursor === undefined ? {} : { from: hex(cursor) }}
    >
      {label}
    </Link>
  );
  return (
    <>
      {revisions.length === 0 ? (
        <p className="muted">This branch has no revisions yet.</p>
      ) : (
        <ul className="cards">
          {revisions.map((revision) => {
            const signature = hex(revision.signature);
            const [title = ""] = revision.commitMessage.split("\n", 1);
            return (
              <li key={signature}>
                <div className="name" title={revision.commitMessage}>
                  {title || <span className="muted">(no message)</span>}
                  {revision.parentOther && <span className="badge">merge</span>}
                </div>
                <div className="meta">
                  #{revision.number.toString()} ·{" "}
                  <span title={signature}>{signature.slice(0, 12)}</span>
                  {revision.committedBy && ` · ${revision.committedBy}`}
                  {` · ${new Date(Number(revision.timestamp)).toLocaleString()}`}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <nav className="pager">
        {from !== undefined && pageLink(undefined, "Latest")}
        {signatureForward && pageLink(signatureForward, "Newer")}
        {signatureBackward && pageLink(signatureBackward, "Older")}
      </nav>
    </>
  );
}

function BranchHistory(props: Omit<HistoryProps, "branch"> & { name: string }) {
  const branch = useQuery(branchQuery(props.repository, props.name));
  if (branch.isPending) return <p className="muted">Loading…</p>;
  if (branch.isError) return <LoadError error={branch.error} what="branch" />;
  return <History {...props} branch={branch.data} />;
}

export function BranchHistoryPage({
  path,
  branch,
  from,
}: {
  path: RepositoryPath;
  branch: string;
  /** The page cursor from the URL, as hex. */
  from: string | undefined;
}) {
  const name = joinRepositoryName(path);
  const repository = useQuery(repositoryQuery(name));
  const cursor = from === undefined ? undefined : fromHex(from);

  let body;
  if (from !== undefined && !cursor?.length) {
    body = <p className="error">This page link is malformed.</p>;
  } else if (repository.isPending) {
    body = <p className="muted">Loading…</p>;
  } else if (repository.isError) {
    body = <LoadError error={repository.error} what="repository" />;
  } else {
    body = (
      <BranchHistory
        path={path}
        repository={repository.data}
        name={branch}
        from={cursor}
      />
    );
  }
  return (
    <>
      <h2 className="page-title">
        <Link to="/$owner/$repo" params={path}>
          {name}
        </Link>{" "}
        / {branch}
      </h2>
      {body}
    </>
  );
}
