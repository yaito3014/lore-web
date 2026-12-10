import { describe, expect, it } from "vitest";
import { fromHex, hex } from "./hex.ts";

describe("hex", () => {
  it("renders bytes as lowercase, zero-padded hex", () => {
    expect(hex(new Uint8Array([0x00, 0x0f, 0xab, 0xff]))).toBe("000fabff");
  });

  it("renders no bytes as an empty string", () => {
    expect(hex(new Uint8Array())).toBe("");
  });
});

describe("fromHex", () => {
  it("parses hex in either case", () => {
    expect(fromHex("000fABff")).toEqual(
      new Uint8Array([0x00, 0x0f, 0xab, 0xff]),
    );
  });

  it.each(["abc", "zz", "0x00", " 00"])("rejects %j", (text) => {
    expect(fromHex(text)).toBeUndefined();
  });
});
