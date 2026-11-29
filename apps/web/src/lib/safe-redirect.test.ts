import { describe, expect, it } from "vitest";
import { DEFAULT_REDIRECT, safeRedirect } from "./safe-redirect";

const ORIGIN = "https://cal.example.com";

describe("safeRedirect", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeRedirect("/settings?google=connected#tokens", ORIGIN)).toBe("/settings?google=connected#tokens");
    expect(safeRedirect("/event-types/abc", ORIGIN)).toBe("/event-types/abc");
    expect(safeRedirect("/settings")).toBe("/settings");
  });

  it("rejects other origins, protocol-relative and backslash tricks", () => {
    for (const value of [
      "//evil.example",
      "/\\evil.example",
      "/\\/evil.example",
      "\\\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "https://evil.example/x",
      "javascript:alert(1)",
      "evil.example",
      "",
      null,
    ]) {
      expect(safeRedirect(value, ORIGIN)).toBe(DEFAULT_REDIRECT);
    }
  });
});
