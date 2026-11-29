import { describe, expect, it } from "vitest";
import { linkSocialResult, socialSignInError } from "./auth-errors";

describe("socialSignInError", () => {
  it("maps a closed sign-up to noAccount and everything else to failed", () => {
    expect(socialSignInError("SIGNUP_DISABLED")).toBe("noAccount");
    expect(socialSignInError("access_denied")).toBe("failed");
    expect(socialSignInError("invalid_code")).toBe("failed");
    expect(socialSignInError(null)).toBeNull();
    expect(socialSignInError("")).toBeNull();
  });
});

describe("linkSocialResult", () => {
  it("reads the settings callback parameters", () => {
    expect(linkSocialResult({ signin: "linked" })).toBe("linked");
    expect(linkSocialResult({ signin: "error", error: "email_doesn't_match" })).toBe("error");
    expect(linkSocialResult({ signin: "linked", error: "unable_to_link_account" })).toBe("error");
    expect(linkSocialResult({})).toBeNull();
    expect(linkSocialResult({ error: "something" })).toBeNull();
  });
});
