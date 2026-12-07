import { describe, expect, it } from "vitest";
import { joinRepositoryName, splitRepositoryName } from "./repository-name.ts";

describe("splitRepositoryName", () => {
  it("splits an owner/name repository name", () => {
    expect(splitRepositoryName("alice/game")).toEqual({
      owner: "alice",
      repo: "game",
    });
  });

  it.each(["game", "alice/", "/game", "alice/game/extra", ""])(
    "has no route for %j",
    (name) => {
      expect(splitRepositoryName(name)).toBeUndefined();
    },
  );

  it("round-trips through joinRepositoryName", () => {
    const parts = splitRepositoryName("alice/game");
    expect(parts && joinRepositoryName(parts)).toBe("alice/game");
  });
});
