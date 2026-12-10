import { create } from "@bufbuild/protobuf";
import {
  Code,
  ConnectError,
  createClient,
  encodeBinaryHeader,
  type ConnectRouter,
} from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { createConnectTransport } from "@connectrpc/connect-web";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { HistoryService } from "#gen/lore_web/v1/history_pb.js";
import { BranchSchema, RepositorySchema } from "#gen/lore/model/v1/model_pb.js";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { RevisionService } from "#gen/lore/revision/v1/revision_pb.js";
import { RevisionSchema } from "#gen/lore/thin_client/v1/model_pb.js";
import { ThinClientService } from "#gen/lore/thin_client/v1/thin_client_pb.js";
import { createSessionStore, SESSION_COOKIE } from "#session";
import { startGrpcServer } from "../testing/grpc-server.ts";
import { createLoreProxy, PARTITION_HEADER } from "./index.ts";

let close: (() => Promise<void>) | undefined;
afterEach(() => close?.());

const repoId = new Uint8Array(16).fill(0xab);

const repo = (name: string) =>
  create(RepositorySchema, { id: new Uint8Array([0xab, 0x01]), name });

async function setup(upstream: (router: ConnectRouter) => void) {
  const server = await startGrpcServer(upstream);
  close = server.close;
  const sessions = createSessionStore({ now: () => 0 });
  const app = createLoreProxy({
    transport: createGrpcTransport({ baseUrl: server.baseUrl }),
    sessions,
  });
  const browser = (cookie?: string) =>
    createConnectTransport({
      baseUrl: "http://lore-web.test/api/lore",
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (cookie !== undefined) headers.set("cookie", cookie);
        return Promise.resolve(
          app.request(String(input), { ...init, headers }),
        );
      },
    });
  const signIn = () =>
    `${SESSION_COOKIE}=${sessions.create({
      token: "lore-token",
      userId: "u1",
      userName: "Alice",
      expiresAt: 100,
    })}`;
  return { browser, signIn };
}

async function collect<T>(stream: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of stream) out.push(item);
  return out;
}

describe("createLoreProxy", () => {
  it("streams RepositoryList from loreserver with the session's token", async () => {
    let seenAuthorization: string | null = null;
    const { browser, signIn } = await setup((router) =>
      router.service(RepositoryService, {
        async *repositoryList(_, ctx) {
          seenAuthorization = ctx.requestHeader.get("authorization");
          yield { repository: repo("alpha") };
          yield { repository: repo("beta") };
        },
      }),
    );
    const client = createClient(RepositoryService, browser(signIn()));
    const responses = await collect(client.repositoryList({}));
    expect(responses.map((r) => r.repository?.name)).toEqual(["alpha", "beta"]);
    expect(responses[0]?.repository?.id).toEqual(new Uint8Array([0xab, 0x01]));
    expect(seenAuthorization).toBe("Bearer lore-token");
  });

  it("answers RepositoryGet from loreserver", async () => {
    let seenName: string | undefined;
    const { browser, signIn } = await setup((router) =>
      router.service(RepositoryService, {
        repositoryGet(req) {
          if (req.query.case === "name") seenName = req.query.value;
          return { repository: repo("alice/game") };
        },
      }),
    );
    const client = createClient(RepositoryService, browser(signIn()));
    const response = await client.repositoryGet({
      query: { case: "name", value: "alice/game" },
    });
    expect(response.repository?.name).toBe("alice/game");
    expect(seenName).toBe("alice/game");
  });

  it("refuses a caller without a session before reaching loreserver", async () => {
    let called = false;
    const { browser } = await setup((router) =>
      router.service(RepositoryService, {
        async *repositoryList() {
          called = true;
          yield* [];
        },
      }),
    );
    const client = createClient(RepositoryService, browser());
    await expect(collect(client.repositoryList({}))).rejects.toMatchObject({
      code: Code.Unauthenticated,
    });
    expect(called).toBe(false);
  });

  it("passes loreserver's error code on", async () => {
    const { browser, signIn } = await setup((router) =>
      router.service(RepositoryService, {
        async *repositoryList() {
          yield* [];
          throw new ConnectError("denied", Code.PermissionDenied);
        },
      }),
    );
    const client = createClient(RepositoryService, browser(signIn()));
    await expect(collect(client.repositoryList({}))).rejects.toMatchObject({
      code: Code.PermissionDenied,
    });
  });

  it("answers methods outside the allowlist as unimplemented", async () => {
    let called = false;
    const { browser, signIn } = await setup((router) =>
      router.service(RepositoryService, {
        repositoryDelete() {
          called = true;
          return {};
        },
      }),
    );
    const client = createClient(RepositoryService, browser(signIn()));
    await expect(client.repositoryDelete({})).rejects.toMatchObject({
      code: Code.Unimplemented,
    });
    expect(called).toBe(false);
  });

  describe("repository-scoped calls", () => {
    async function setupBranchList() {
      const seen: { partition?: string | null; repositoryId?: string | null } =
        {};
      const { browser, signIn } = await setup((router) =>
        router.service(RevisionService, {
          async *branchList(_, ctx) {
            seen.partition = ctx.requestHeader.get(PARTITION_HEADER);
            seen.repositoryId = ctx.requestHeader.get("urc-repository-id-bin");
            yield { branch: create(BranchSchema, { name: "main" }) };
          },
        }),
      );
      const client = createClient(RevisionService, browser(signIn()));
      return { client, seen };
    }

    it("forwards the repository the browser names to loreserver", async () => {
      const { client, seen } = await setupBranchList();
      const responses = await collect(
        client.branchList(
          {},
          { headers: { [PARTITION_HEADER]: encodeBinaryHeader(repoId) } },
        ),
      );
      expect(responses.map((r) => r.branch?.name)).toEqual(["main"]);
      expect(seen.partition).toBe(encodeBinaryHeader(repoId));
    });

    it.each([
      ["an id shorter than 16 bytes", new Uint8Array(15).fill(0xab)],
      ["an id longer than 16 bytes", new Uint8Array(17).fill(0xab)],
      ["the namespace root's all-zero id", new Uint8Array(16)],
    ])("refuses %s before reaching loreserver", async (_, id) => {
      const { client, seen } = await setupBranchList();
      await expect(
        collect(
          client.branchList(
            {},
            { headers: { [PARTITION_HEADER]: encodeBinaryHeader(id) } },
          ),
        ),
      ).rejects.toMatchObject({ code: Code.InvalidArgument });
      expect(seen).toEqual({});
    });

    it("refuses a repository header that is not base64", async () => {
      const { client, seen } = await setupBranchList();
      await expect(
        collect(
          client.branchList({}, { headers: { [PARTITION_HEADER]: "!!" } }),
        ),
      ).rejects.toMatchObject({ code: Code.InvalidArgument });
      expect(seen).toEqual({});
    });

    it("does not pass the legacy repository header on", async () => {
      const { client, seen } = await setupBranchList();
      await collect(
        client.branchList(
          {},
          {
            headers: {
              [PARTITION_HEADER]: encodeBinaryHeader(repoId),
              "urc-repository-id-bin": encodeBinaryHeader(new Uint8Array(16)),
            },
          },
        ),
      );
      expect(seen.repositoryId).toBeNull();
    });
  });

  it("answers BranchGet from loreserver", async () => {
    const { browser, signIn } = await setup((router) =>
      router.service(RevisionService, {
        branchGet: (req) => ({
          branch: create(BranchSchema, {
            name: req.query.case === "name" ? req.query.value : "",
          }),
        }),
      }),
    );
    const client = createClient(RevisionService, browser(signIn()));
    const response = await client.branchGet(
      { query: { case: "name", value: "feature/x" } },
      { headers: { [PARTITION_HEADER]: encodeBinaryHeader(repoId) } },
    );
    expect(response.branch?.name).toBe("feature/x");
  });

  describe("BranchHistory", () => {
    const signature = (n: number) => new Uint8Array(32).fill(n);
    const inRepo = {
      headers: { [PARTITION_HEADER]: encodeBinaryHeader(repoId) },
    };

    async function setupHistory({
      numbers,
      revisionInfo,
    }: {
      numbers: readonly number[];
      revisionInfo?: (n: number) => Promise<void>;
    }) {
      const upstream: { method: string; headers: Headers; start?: unknown }[] =
        [];
      const { browser, signIn } = await setup((router) => {
        router.service(RevisionService, {
          revisionList(req, ctx) {
            upstream.push({
              method: "revisionList",
              headers: ctx.requestHeader,
              start: req.start,
            });
            return {
              items: numbers.map((n) => ({
                number: BigInt(n),
                signature: signature(n),
              })),
              signatureForward: signature(0xf0),
              signatureBackward: signature(0xb0),
            };
          },
        });
        router.service(ThinClientService, {
          async revisionInfo(req, ctx) {
            upstream.push({
              method: "revisionInfo",
              headers: ctx.requestHeader,
            });
            if (req.query.case !== "signature") throw new Error("by signature");
            const n = req.query.value[0] ?? 0;
            await revisionInfo?.(n);
            return {
              revision: create(RevisionSchema, {
                signature: req.query.value,
                number: BigInt(n),
                commitMessage: `revision ${n}`,
              }),
            };
          },
        });
      });
      return {
        client: (cookie = signIn()) =>
          createClient(HistoryService, browser(cookie)),
        upstream,
      };
    }

    it("returns the page's revisions in order, with details and cursors", async () => {
      const { client, upstream } = await setupHistory({
        numbers: [3, 2, 1],
        // Answer out of order: the newest revision last.
        revisionInfo: (n) => sleep(10 * n),
      });
      const response = await client().branchHistory(
        { start: { case: "signature", value: signature(7) } },
        inRepo,
      );
      expect(
        response.revisions.map((r) => [r.number, r.commitMessage]),
      ).toEqual([
        [3n, "revision 3"],
        [2n, "revision 2"],
        [1n, "revision 1"],
      ]);
      expect(response.signatureForward).toEqual(signature(0xf0));
      expect(response.signatureBackward).toEqual(signature(0xb0));
      expect(upstream[0]?.start).toEqual({
        case: "signature",
        value: signature(7),
      });
      expect(upstream.map((u) => u.method).sort()).toEqual([
        "revisionInfo",
        "revisionInfo",
        "revisionInfo",
        "revisionList",
      ]);
      for (const { headers } of upstream) {
        expect(headers.get("authorization")).toBe("Bearer lore-token");
        expect(headers.get(PARTITION_HEADER)).toBe(encodeBinaryHeader(repoId));
      }
    });

    it("keeps at most 8 RevisionInfo calls in flight", async () => {
      let inFlight = 0;
      let most = 0;
      const { client } = await setupHistory({
        numbers: Array.from({ length: 20 }, (_, i) => 20 - i),
        revisionInfo: async () => {
          most = Math.max(most, ++inFlight);
          await sleep(5);
          inFlight--;
        },
      });
      const response = await client().branchHistory({}, inRepo);
      expect(response.revisions).toHaveLength(20);
      expect(most).toBe(8);
    });

    it("passes an error from RevisionInfo on", async () => {
      const { client } = await setupHistory({
        numbers: [2, 1],
        revisionInfo: (n) => {
          if (n === 1) throw new ConnectError("gone", Code.NotFound);
          return Promise.resolve();
        },
      });
      await expect(client().branchHistory({}, inRepo)).rejects.toMatchObject({
        code: Code.NotFound,
      });
    });

    it("refuses a caller without a session before reaching loreserver", async () => {
      const { client, upstream } = await setupHistory({ numbers: [1] });
      await expect(client("").branchHistory({}, inRepo)).rejects.toMatchObject({
        code: Code.Unauthenticated,
      });
      expect(upstream).toEqual([]);
    });

    it("refuses an invalid repository id before reaching loreserver", async () => {
      const { client, upstream } = await setupHistory({ numbers: [1] });
      await expect(
        client().branchHistory(
          {},
          {
            headers: {
              [PARTITION_HEADER]: encodeBinaryHeader(new Uint8Array(16)),
            },
          },
        ),
      ).rejects.toMatchObject({ code: Code.InvalidArgument });
      expect(upstream).toEqual([]);
    });
  });
});
