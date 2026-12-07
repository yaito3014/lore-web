import { createServer } from "node:http2";
import type { AddressInfo } from "node:net";
import type { ConnectRouter } from "@connectrpc/connect";
import { connectNodeAdapter } from "@connectrpc/connect-node";

/** Serves `routes` over plaintext HTTP/2 (h2c) on a free port, as loreserver and kaguya-auth do inside kaguya. */
export async function startGrpcServer(
  routes: (router: ConnectRouter) => void,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = createServer(connectNodeAdapter({ routes, grpc: true }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}
