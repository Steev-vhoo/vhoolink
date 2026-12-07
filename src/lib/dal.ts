import "server-only";
import { and, asc, count, desc, eq, isNull, notExists, sql } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db";
import { draftEdits, draftMedia, drafts, media, profiles, sourcePosts } from "@/db/schema";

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

export async function getOwnedDraft(userId: string, profileId: string, draftId: string) {
  const profile = await getOwnedProfile(userId, profileId);
  if (!profile || !/^[0-9a-f-]{36}$/i.test(draftId)) return null;
  const [draft] = await getDb()
    .select()
    .from(drafts)
    .where(and(eq(drafts.id, draftId), eq(drafts.profileId, profile.id)))
    .limit(1);
  return draft ? { profile, draft } : null;
}

export async function listDrafts(profileId: string, limit = 50) {
  return getDb()
    .select()
    .from(drafts)
    .where(eq(drafts.profileId, profileId))
    .orderBy(desc(drafts.createdAt))
    .limit(limit);
}

export async function countUnappliedEdits(profileId: string) {
  const [row] = await getDb()
    .select({ n: count() })
    .from(draftEdits)
    .innerJoin(drafts, eq(draftEdits.draftId, drafts.id))
    .where(and(eq(drafts.profileId, profileId), isNull(draftEdits.appliedAt)));
  return row?.n ?? 0;
}

/** Uploads for a profile that aren't part of any draft yet (still on the write page). */
export async function listUnattachedMedia(profileId: string) {
  return getDb()
    .select()
    .from(media)
    .where(
      and(
        eq(media.profileId, profileId),
        notExists(getDb().select({ x: sql`1` }).from(draftMedia).where(eq(draftMedia.mediaId, media.id))),
      ),
    )
    .orderBy(asc(media.createdAt));
}

export async function listDraftMedia(draftId: string) {
  return getDb()
    .select({ media })
    .from(draftMedia)
    .innerJoin(media, eq(draftMedia.mediaId, media.id))
    .where(eq(draftMedia.draftId, draftId))
    .orderBy(asc(draftMedia.position))
    .then((rows) => rows.map((r) => r.media));
}
