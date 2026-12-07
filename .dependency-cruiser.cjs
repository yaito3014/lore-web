/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "web-not-to-server",
      comment: "The browser bundle must not pull in server code.",
      severity: "error",
      from: { path: "^src/web/" },
      to: { path: "^src/server/" },
    },
    {
      name: "server-not-to-web",
      severity: "error",
      from: { path: "^src/server/" },
      to: { path: "^src/web/" },
    },
    {
      name: "server-feature-entry-only",
      comment:
        "A server feature is reached only through its entry point (package.json imports).",
      severity: "error",
      from: { path: "^src/server/([^/]+)/" },
      to: {
        path: "^src/server/[^/]+/",
        pathNot: [
          "^src/server/$1/",
          "^src/server/[^/]+/index\\.ts$",
          "^src/server/testing/",
        ],
      },
    },
    {
      name: "server-root-to-feature-entry-only",
      comment:
        "The composition root also wires features through their entry points.",
      severity: "error",
      from: { path: "^src/server/[^/]+$" },
      to: {
        path: "^src/server/[^/]+/",
        pathNot: ["^src/server/[^/]+/index\\.ts$", "^src/server/testing/"],
      },
    },
    {
      name: "test-support-only-in-tests",
      severity: "error",
      from: { path: "^src/", pathNot: "\\.test\\.tsx?$" },
      to: { path: "^src/server/testing/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.web.json" },
    enhancedResolveOptions: { extensions: [".ts", ".tsx", ".js", ".d.ts"] },
  },
};
