"use client";
import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";

export const authClient = createAuthClient({
  plugins: [
    twoFactorClient({
      onTwoFactorRedirect({ twoFactorMethods }) {
        if (typeof window !== "undefined") window.location.assign("/login?mfa=1&methods=" + twoFactorMethods.join(","));
      },
    }),
    passkeyClient(),
  ],
});
