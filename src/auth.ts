import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import LinkedIn from "next-auth/providers/linkedin";
import { getDb } from "@/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";

/**
 * Single-user app: only emails in ALLOWED_EMAILS may sign in.
 * If the list is empty, nobody can sign in (fail closed).
 */
function isAllowed(email: string | null | undefined) {
  if (!email) return false;
  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

function providers(): NextAuthConfig["providers"] {
  const list: NextAuthConfig["providers"] = [];
  if (process.env.AUTH_GOOGLE_ID) list.push(Google);
  // Optional: needs a LinkedIn developer app with "Sign In with LinkedIn using OpenID Connect".
  if (process.env.AUTH_LINKEDIN_ID) list.push(LinkedIn);
  return list;
}

export const enabledProviders = () =>
  [
    process.env.AUTH_GOOGLE_ID && { id: "google", name: "Google" },
    process.env.AUTH_LINKEDIN_ID && { id: "linkedin", name: "LinkedIn" },
  ].filter(Boolean) as { id: string; name: string }[];

/**
 * Env vars the app needs, by name only. Shown on the sign-in page when missing,
 * so a half-configured deployment says what's wrong instead of returning a 500.
 */
export function missingConfig(): string[] {
  const required = ["DATABASE_URL", "AUTH_SECRET", "ALLOWED_EMAILS", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "ANTHROPIC_API_KEY"];
  return required.filter((k) => !process.env[k]);
}

// Lazy config so the DB client is only created at request time, not during build.
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  // Without a database, skip the adapter so reading the session (always empty) still works;
  // sign-in is disabled on the home page until DATABASE_URL is set.
  adapter: process.env.DATABASE_URL
    ? DrizzleAdapter(getDb(), {
        usersTable: users,
        accountsTable: accounts,
        sessionsTable: sessions,
        verificationTokensTable: verificationTokens,
      })
    : undefined,
  // JWT sessions: no DB round-trip to read the session on every request.
  session: { strategy: "jwt" },
  providers: providers(),
  pages: { signIn: "/", error: "/" },
  callbacks: {
    signIn({ user, account, profile }) {
      // Google: only accept addresses Google has verified.
      if (account?.provider === "google" && profile?.email_verified === false) return false;
      return isAllowed(user.email);
    },
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      return session;
    },
  },
}));
