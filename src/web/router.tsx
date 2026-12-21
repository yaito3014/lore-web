import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { App } from "./App.tsx";
import { BranchHistoryPage } from "./BranchHistoryPage.tsx";
import { RepoList } from "./RepoList.tsx";
import { RepositoryPage } from "./RepositoryPage.tsx";

const rootRoute = createRootRoute({ component: App });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: RepoList,
});

const repositoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "$owner/$repo",
  component: function RepositoryRoute() {
    return <RepositoryPage path={repositoryRoute.useParams()} />;
  },
});

// Branch names may contain slashes, so the branch is the rest of the path.
const historyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "$owner/$repo/history/$",
  validateSearch: (search: Record<string, unknown>): { from?: string } =>
    typeof search["from"] === "string" ? { from: search["from"] } : {},
  component: function HistoryRoute() {
    const { owner, repo, _splat = "" } = historyRoute.useParams();
    const { from } = historyRoute.useSearch();
    return (
      <BranchHistoryPage path={{ owner, repo }} branch={_splat} from={from} />
    );
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, repositoryRoute, historyRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
