/** Better Auth error code of a refused sign-up (API `SIGNUP_DISABLED`). */
export const SIGNUP_DISABLED = "SIGNUP_DISABLED";

export type SocialSignInError = "noAccount" | "failed";

/**
 * Meaning of `/sign-in?error=…` after a Google round trip: a closed sign-up
 * for an unknown email, or any other OAuth failure.
 */
export function socialSignInError(error: string | null): SocialSignInError | null {
  if (!error) return null;
  return error === SIGNUP_DISABLED ? "noAccount" : "failed";
}

/**
 * Outcome of `/settings?signin=…` after `linkSocial`: Better Auth appends
 * `error=…` to the error callback URL.
 */
export function linkSocialResult(params: { signin?: string | null; error?: string | null }): "linked" | "error" | null {
  if (params.signin !== "linked" && params.signin !== "error") return null;
  return params.signin === "linked" && !params.error ? "linked" : "error";
}
