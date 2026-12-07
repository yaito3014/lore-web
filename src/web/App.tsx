import { useQuery } from "@tanstack/react-query";
import { fetchMe } from "./me.ts";
import { RepoList } from "./RepoList.tsx";

function SignIn() {
  const failed = new URLSearchParams(location.search).get("login") === "failed";
  return (
    <>
      {failed && <p className="error">Login failed. Please try again.</p>}
      <p>Sign in to browse the repositories you can access.</p>
      <p>
        <a className="btn" href="/auth/login">
          Sign in
        </a>
      </p>
    </>
  );
}

export function App() {
  const me = useQuery({ queryKey: ["me"], queryFn: fetchMe });

  let main;
  if (me.isPending) main = <p className="muted">Loading…</p>;
  else if (me.isError) main = <p className="error">Something went wrong.</p>;
  else if (me.data === null) main = <SignIn />;
  else main = <RepoList />;

  return (
    <>
      <header>
        <h1>Lore</h1>
        {me.data && (
          <div className="user">
            {me.data.userName || me.data.userId} ·{" "}
            <a href="/auth/logout">Sign out</a>
          </div>
        )}
      </header>
      <main>{main}</main>
    </>
  );
}
