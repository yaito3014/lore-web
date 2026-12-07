import { describe, expect, it } from "vitest";
import { hex } from "./hex.ts";

describe("hex", () => {
  it("renders bytes as lowercase, zero-padded hex", () => {
    expect(hex(new Uint8Array([0x00, 0x0f, 0xab, 0xff]))).toBe("000fabff");
  });

  it("renders no bytes as an empty string", () => {
    expect(hex(new Uint8Array())).toBe("");
  });
});
