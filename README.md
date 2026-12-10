# lore-web

A web GUI for a self-hosted [Lore](https://github.com/EpicGames/lore) server:
browse repositories, branches, history, trees and diffs, and manage
repositories and branches, without a local clone. Work that needs a clone
(commits, merges, conflict resolution) belongs to Lore Desktop.

It is deployed by [kaguya](https://github.com/yaito3014/kaguya) and succeeds
kaguya's Rust `web/` frontend (see `git log -- web` there, from 0391dcc).

## Development

Requires the Node version in [.node-version](.node-version); version managers
that read that file (fnm, nodenv, mise with `idiomatic_version_file_enable_tools`
including `node`) pick it up.

```sh
npm ci          # also generates src/gen from proto/ and api/
npm run dev:server
npm run dev:web # Vite on :5173, proxying /api, /auth and /healthz to :8090
```

To try a change against the real deployment, `npm run dev:kaguya` runs both
against kaguya's loreserver and kaguya-auth, reached through an SSH tunnel to
their containers (`ssh kaguya` by default; see the script for overrides). It
reads the OIDC issuer and client ID from kaguya's `.env`, and sign-in needs
the redirect URI below registered at the provider.

Before pushing: `npm run format:check`, `npm run lint`, `npm run typecheck`,
`npm test`, `npm run build` (what CI runs).

The backend runs its TypeScript directly on Node (type stripping), so code
under `src/server` must use erasable syntax only; `tsc` enforces it.

### How it talks to Lore

The browser talks only to the backend. The backend signs the user in at the
OIDC provider (authorization code with PKCE), exchanges the ID token at
kaguya-auth (`UrcAuthApi.ExchangeExternalTokenForUserToken`) for the user's
Lore token, and keeps that token in an in-memory session behind an HttpOnly
cookie. The browser calls Lore's own gRPC services over the Connect protocol
under `/api/lore`; the backend forwards each call to loreserver with the
user's token, for the methods allowlisted in
[src/server/lore/index.ts](src/server/lore/index.ts). Repository-scoped calls
name the repository in the `lore-partition-bin` header, which the backend
checks and passes on; loreserver then asks kaguya-auth whether the user may
access that repository. Where a page would otherwise take one Lore call per
row, the backend serves lore-web's own service from [api/](api) under the
same prefix: `HistoryService.BranchHistory` calls `RevisionList`, then
`RevisionInfo` for each revision on the page. Sessions do not survive a
restart, so run a single replica.

### Configuration

| Variable                | Default             | Meaning                                                                                           |
| ----------------------- | ------------------- | ------------------------------------------------------------------------------------------------- |
| `LORE_WEB_OIDC_ISSUER`  | required            | OIDC issuer URL, exactly as the provider states it                                                |
| `LORE_WEB_CLIENT_ID`    | required            | Public OIDC client ID                                                                             |
| `LORE_WEB_REDIRECT_URI` | required            | `https://<host>/auth/callback`, registered at the provider; `http` drops `Secure` from the cookie |
| `LORE_WEB_AUTH_GRPC`    | `http://auth:8080`  | kaguya-auth's gRPC endpoint                                                                       |
| `LORE_WEB_LORE_GRPC`    | `http://lore:41337` | loreserver's gRPC endpoint                                                                        |
| `LORE_WEB_LISTEN`       | `0.0.0.0:8090`      | `<host>:<port>` or `[<ipv6>]:<port>`                                                              |
| `LORE_WEB_STATIC_DIR`   | `dist/web`          | Built SPA served by the backend                                                                   |

With `npm run dev:web`, register `http://localhost:5173/auth/callback` as the
redirect URI so the session cookie lands on Vite's origin.

### Lore protocol

[proto/](proto) is a copy of `lore-proto/proto` from the Lore release kaguya
deploys; [proto/UPSTREAM](proto/UPSTREAM) records the tag and commit. To move
to another release:

```sh
scripts/vendor-protos.sh v0.16.0
npm run generate
```

lore-web's own services live in [api/](api) and import the vendored protos;
[buf.yaml](buf.yaml) makes the two directories one workspace.

## License

MIT. See [LICENSE](LICENSE).
