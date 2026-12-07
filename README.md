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
npm ci          # also generates src/gen from proto/
npm run dev:server
npm run dev:web # Vite on :5173, proxying /api, /auth and /healthz to :8090
```

Before pushing: `npm run format:check`, `npm run lint`, `npm run typecheck`,
`npm test`, `npm run build` (what CI runs).

The backend runs its TypeScript directly on Node (type stripping), so code
under `src/server` must use erasable syntax only; `tsc` enforces it.

### Configuration

| Variable              | Default        | Meaning                              |
| --------------------- | -------------- | ------------------------------------ |
| `LORE_WEB_LISTEN`     | `0.0.0.0:8090` | `<host>:<port>` or `[<ipv6>]:<port>` |
| `LORE_WEB_STATIC_DIR` | `dist/web`     | Built SPA served by the backend      |

### Lore protocol

[proto/](proto) is a copy of `lore-proto/proto` from the Lore release kaguya
deploys; [proto/UPSTREAM](proto/UPSTREAM) records the tag and commit. To move
to another release:

```sh
scripts/vendor-protos.sh v0.16.0
npm run generate
```

## License

MIT. See [LICENSE](LICENSE).
