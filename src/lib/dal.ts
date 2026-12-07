import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db";
import { profiles, sourcePosts } from "@/db/schema";

export type CurrentUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
};

/** Data Access Layer: every server-side read/write goes through a verified user. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Auth.js uses crypto.getRandomValues() while reading the session; io() keeps
  // that read at request time instead of the prerendered shell (Cache Components).
  await io();
  const session = await auth();
  const u = session?.user;
  if (!u?.id) return null;
  return {
    id: u.id,
    name: u.name ?? null,
    email: u.email ?? null,
    image: u.image ?? null,
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return user;
}

export async function listProfiles(userId: string) {
  return getDb()
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .orderBy(desc(profiles.createdAt));
}

/** Returns the profile only if it belongs to the user. */
export async function getOwnedProfile(userId: string, profileId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(profileId)) return null;
  const [row] = await getDb()
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, profileId), eq(profiles.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function listSourcePosts(profileId: string) {
  return getDb()
    .select()
    .from(sourcePosts)
    .where(eq(sourcePosts.profileId, profileId))
    .orderBy(sql`${sourcePosts.postedAt} desc nulls last`, desc(sourcePosts.createdAt));
}
