import { create } from "@bufbuild/protobuf";
import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { createConnectTransport } from "@connectrpc/connect-web";
import { afterEach, describe, expect, it } from "vitest";
import { RepositorySchema } from "#gen/lore/model/v1/model_pb.js";
import { RepositoryService } from "#gen/lore/repository/v1/repository_pb.js";
import { createSessionStore, SESSION_COOKIE } from "#session";
import { startGrpcServer } from "../testing/grpc-server.ts";
import { createLoreProxy } from "./index.ts";

let close: (() => Promise<void>) | undefined;
afterEach(() => close?.());

const repo = (name: string) =>
  create(RepositorySchema, { id: new Uint8Array([0xab, 0x01]), name });

async function setup(
  repositoryList: (
    req: unknown,
    authorization: string | null,
  ) => AsyncIterable<{ repository: ReturnType<typeof repo> }>,
) {
  const upstreamCalls: string[] = [];
  const server = await startGrpcServer((router) =>
    router.service(RepositoryService, {
      repositoryList: (req, ctx) =>
        repositoryList(req, ctx.requestHeader.get("authorization")),
      repositoryDelete: () => {
        upstreamCalls.push("repositoryDelete");
        return {};
      },
    }),
  );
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
  return { browser, signIn, upstreamCalls };
}

async function collect<T>(stream: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of stream) out.push(item);
  return out;
}

describe("createLoreProxy", () => {
  it("streams RepositoryList from loreserver with the session's token", async () => {
    let seenAuthorization: string | null = null;
    const { browser, signIn } = await setup(async function* (_, authorization) {
      seenAuthorization = authorization;
      yield { repository: repo("alpha") };
      yield { repository: repo("beta") };
    });
    const client = createClient(RepositoryService, browser(signIn()));
    const responses = await collect(client.repositoryList({}));
    expect(responses.map((r) => r.repository?.name)).toEqual(["alpha", "beta"]);
    expect(responses[0]?.repository?.id).toEqual(new Uint8Array([0xab, 0x01]));
    expect(seenAuthorization).toBe("Bearer lore-token");
  });

  it("refuses a caller without a session before reaching loreserver", async () => {
    let called = false;
    const { browser } = await setup(async function* () {
      called = true;
      yield* [];
    });
    const client = createClient(RepositoryService, browser());
    await expect(collect(client.repositoryList({}))).rejects.toMatchObject({
      code: Code.Unauthenticated,
    });
    expect(called).toBe(false);
  });

  it("passes loreserver's error code on", async () => {
    const { browser, signIn } = await setup(async function* () {
      yield* [];
      throw new ConnectError("denied", Code.PermissionDenied);
    });
    const client = createClient(RepositoryService, browser(signIn()));
    await expect(collect(client.repositoryList({}))).rejects.toMatchObject({
      code: Code.PermissionDenied,
    });
  });

  it("answers methods outside the allowlist as unimplemented", async () => {
    const { browser, signIn, upstreamCalls } = await setup(
      async function* () {},
    );
    const client = createClient(RepositoryService, browser(signIn()));
    await expect(client.repositoryDelete({})).rejects.toMatchObject({
      code: Code.Unimplemented,
    });
    expect(upstreamCalls).toEqual([]);
  });
});
