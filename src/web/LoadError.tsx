import { Code, ConnectError } from "@connectrpc/connect";

/** Explains why loading `what` from Lore failed. */
export function LoadError({ error, what }: { error: unknown; what: string }) {
  switch (ConnectError.from(error).code) {
    case Code.Unauthenticated:
      return (
        <p className="error">
          Your session has ended. <a href="/auth/login">Sign in again</a>.
        </p>
      );
    // loreserver answers a repository the caller may not see as not found.
    case Code.NotFound:
    case Code.PermissionDenied:
      return (
        <p className="error">Could not find the {what}, or you lack access.</p>
      );
    default:
      return <p className="error">Could not load the {what}.</p>;
  }
}
