/** The route parameters of a repository page. */
export interface RepositoryPath {
  readonly owner: string;
  readonly repo: string;
}

/**
 * Splits a kaguya-auth repository name, `<owner>/<name>`, into the parts its
 * page is addressed by. Names of any other shape have no page.
 */
export function splitRepositoryName(name: string): RepositoryPath | undefined {
  const parts = name.split("/");
  if (parts.length !== 2) return undefined;
  const [owner, repo] = parts;
  if (!owner || !repo) return undefined;
  return { owner, repo };
}

export function joinRepositoryName({ owner, repo }: RepositoryPath): string {
  return `${owner}/${repo}`;
}
