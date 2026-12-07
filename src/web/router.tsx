import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { App } from "./App.tsx";
import { RepoList } from "./RepoList.tsx";
import { RepositoryPage } from "./RepositoryPage.tsx";
import { joinRepositoryName } from "./repository-name.ts";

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
    return (
      <RepositoryPage name={joinRepositoryName(repositoryRoute.useParams())} />
    );
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, repositoryRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
