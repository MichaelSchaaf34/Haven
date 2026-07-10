import { emailOTPClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/**
 * Better Auth browser client. Same-origin: requests go to /api/auth/* and the
 * Vite proxy forwards them to Fastify, so the session cookie stays first-party.
 */
export const authClient = createAuthClient({
  plugins: [emailOTPClient()],
});

export type SessionUser = { id: string; name: string; email: string; image?: string | null };
