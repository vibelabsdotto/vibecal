import { serverApi } from "./server-api";
import type { PublicInstance } from "./types";

/** `GET /v1/public/instance`; without an answer: no Google button, sign-up shown. */
export async function getPublicInstance(): Promise<PublicInstance> {
  try {
    return await serverApi<PublicInstance>("/v1/public/instance");
  } catch {
    return { googleSignIn: false, signupOpen: true };
  }
}
