import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP } from 'better-auth/plugins';
import { config } from '../config';
import type { Db } from '../db/client';
import * as schema from '../db/schema';

/**
 * Better Auth (M1) — the same "simple login" as the big AI apps:
 * Continue with Google, Continue with GitHub, or email me a one-time code.
 * No passwords are ever created or stored. Sessions are server-side rows in
 * our SQLite, delivered as an httpOnly cookie (no tokens in localStorage).
 *
 * `otpSink` exists so tests (and the dev console) can observe the OTP —
 * in dev we deliberately print the code to the `pnpm dev` terminal instead
 * of requiring an SMTP account. Real email delivery is config, not code.
 */
export function createAuth(db: Db, otpSink?: (email: string, otp: string) => void) {
  const social: Record<string, { clientId: string; clientSecret: string }> = {};
  // Only offer providers that are actually configured in .env — the UI
  // shows the buttons either way and explains what's missing.
  if (config.googleClientId && config.googleClientSecret) {
    social.google = { clientId: config.googleClientId, clientSecret: config.googleClientSecret };
  }
  if (config.githubClientId && config.githubClientSecret) {
    social.github = { clientId: config.githubClientId, clientSecret: config.githubClientSecret };
  }

  return betterAuth({
    baseURL: config.betterAuthUrl,
    secret: config.betterAuthSecret,
    // CSRF protection: Better Auth rejects state-changing requests whose
    // Origin isn't trusted. The Vite dev server proxies to us from :5173;
    // HAVEN_PUBLIC_URL adds the addresses you reach Haven at remotely
    // (your Tailscale HTTPS name), so signing in from your phone works.
    trustedOrigins: ['http://localhost:5173', 'http://localhost:3001', ...config.publicUrls],
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.users,
        session: schema.authSessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    socialProviders: social,
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        async sendVerificationOTP({ email, otp }) {
          if (otpSink) return otpSink(email, otp);
          // Dev delivery: the terminal running `pnpm dev` IS the inbox.
          // (SMTP/Resend drop in here later without touching anything else.)
          console.log(`\n  ✉  HAVEN sign-in code for ${email}: ${otp}\n`);
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
