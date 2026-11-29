"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * Better Auth client, same origin (`/api/auth/*` is rewritten to the API).
 * Sign-up accepts the additional fields `timeZone` and `locale`.
 */
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    inferAdditionalFields({
      user: {
        timeZone: { type: "string", required: false },
        locale: { type: "string", required: false },
      },
    }),
  ],
});
