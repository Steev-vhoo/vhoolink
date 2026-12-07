import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthConfig } from "next-auth";
import GitHub from "next-auth/providers/github";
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
  if (process.env.AUTH_GITHUB_ID) list.push(GitHub);
  // Optional: needs a LinkedIn developer app with "Sign In with LinkedIn using OpenID Connect".
  if (process.env.AUTH_LINKEDIN_ID) list.push(LinkedIn);
  return list;
}

export const enabledProviders = () =>
  [
    process.env.AUTH_GITHUB_ID && { id: "github", name: "GitHub" },
    process.env.AUTH_LINKEDIN_ID && { id: "linkedin", name: "LinkedIn" },
  ].filter(Boolean) as { id: string; name: string }[];

// Lazy config so the DB client is only created at request time, not during build.
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  // JWT sessions: no DB round-trip to read the session on every request.
  session: { strategy: "jwt" },
  providers: providers(),
  pages: { signIn: "/", error: "/" },
  callbacks: {
    signIn({ user }) {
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
