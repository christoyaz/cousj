// The public build-time values (design 05 §18.2, 01 §6.2): EXPO_PUBLIC_* only. Expo inlines them into the
// app in plain text, so none is ever a secret, and no URL may carry credentials. Validated with zod by
// getEnv(), which the first code that reads the values (lib/supabase.ts, with its step) calls at boot, so a
// bad value stops the app then (05 §2). The build profile is checked with them and named as APP_ENV, the
// variable app.config.ts takes it from (B08b). The error names the variable and never prints its value.
import { z } from 'zod';

export type AppEnv = 'development' | 'e2e' | 'staging' | 'production';

/**
 * A URL with no user name or password in it (review round 1). zod runs a refinement even after the URL
 * check failed, so this never throws: a value that is not a URL is simply refused, and named, not printed.
 */
function withoutCredentials(value: string, allowUser = false): boolean {
  try {
    const url = new URL(value);
    return (allowUser || url.username === '') && url.password === '';
  } catch {
    return false;
  }
}

export interface Env {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** Keycloak's end-session endpoint: set on the test server only, never in production (B08b). */
  idpEndSessionUrl: string | undefined;
}

type Name = 'EXPO_PUBLIC_SUPABASE_URL' | 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY';

// The inputs are unknown: expo-modules-core types every process.env value as `any`, and zod checks them.
export function parseEnv(
  source: Record<Name, unknown> & { EXPO_PUBLIC_IDP_END_SESSION_URL?: unknown },
  appEnv: AppEnv,
): Env {
  // The profile comes from app.config.ts' `extra`, untyped: a value outside the four is refused here.
  const profile = z.enum(['development', 'e2e', 'staging', 'production']).safeParse(appEnv);
  const schema = z.object({
    // Plain HTTP only to the LAN stack, in the development build (01 §5.2.4); TLS everywhere else.
    EXPO_PUBLIC_SUPABASE_URL: z
      .url({ protocol: profile.data === 'development' ? /^https?$/ : /^https$/ })
      .refine(withoutCredentials),
    // The publishable key only: a secret key must never reach the app.
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().regex(/^sb_publishable_[A-Za-z0-9_-]+$/),
    // The student's rule of Sat 28 Nov 2026: Sign out also opens the test server's logout page. Only
    // Keycloak has one here, so the production build (Entra) must not name one. No query of its own: the
    // app adds client_id and the way back (features/auth/sign-in.ts endSessionFor).
    EXPO_PUBLIC_IDP_END_SESSION_URL: z
      .union([
        z.literal(''),
        z.undefined(),
        z
          .url({ protocol: profile.data === 'development' ? /^https?$/ : /^https$/ })
          .refine((value) => withoutCredentials(value) && new URL(value).search === '')
          .refine(() => profile.data !== 'production'),
      ])
      .optional(),
  });
  const parsed = schema.safeParse(source);
  if (!profile.success || !parsed.success) {
    const names = [
      ...new Set([
        ...(profile.success ? [] : ['APP_ENV']),
        ...(parsed.error?.issues ?? []).map((issue) => String(issue.path[0])),
      ]),
    ];
    throw new Error(
      `Invalid build-time configuration: ${names.join(', ')} (see apps/mobile/.env.example)`,
    );
  }
  return {
    supabaseUrl: parsed.data.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: parsed.data.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    idpEndSessionUrl: parsed.data.EXPO_PUBLIC_IDP_END_SESSION_URL || undefined,
  };
}

/** This build's values: each process.env.EXPO_PUBLIC_* is written out, so Expo can inline it. */
export function getEnv(appEnv: AppEnv): Env {
  return parseEnv(
    {
      EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      EXPO_PUBLIC_IDP_END_SESSION_URL: process.env.EXPO_PUBLIC_IDP_END_SESSION_URL,
    },
    appEnv,
  );
}

/**
 * The names on About's authors line (M66b), or nothing: the repository is public and holds no real name, so the
 * build supplies them. Apart from getEnv(), so a build with a bad value elsewhere still shows About.
 */
export function getAuthors(): string | undefined {
  const value: unknown = process.env.EXPO_PUBLIC_AUTHORS; // typed `any` by expo-modules-core
  return (typeof value === 'string' && value.trim()) || undefined;
}
