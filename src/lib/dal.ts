import "server-only";
import { desc, eq } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";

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
