"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { media } from "@/db/schema";
import { deleteMediaBlobs } from "@/lib/blob";
import { getOwnedProfile, requireUser } from "@/lib/dal";
import { mediaPrefix } from "@/lib/media-limits";

async function ownedProfile(profileId: string) {
  const user = await requireUser();
  const profile = await getOwnedProfile(user.id, profileId);
  if (!profile) throw new Error("Profile not found");
  return { user, profile };
}

/** A URL is accepted only if it's a Vercel Blob URL inside the user's own folder. */
function isOwnBlobUrl(raw: string, userId: string) {
  try {
    const u = new URL(raw);
    const blobHost = u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com");
    // Local testing against a mock Blob API (VERCEL_BLOB_API_URL) serves from another host.
    const mockHost = !!process.env.VERCEL_BLOB_API_URL && raw.startsWith(new URL(process.env.VERCEL_BLOB_API_URL).origin);
    return (blobHost || mockHost) && decodeURIComponent(u.pathname).startsWith(`/${mediaPrefix(userId)}`);
  } catch {
    return false;
  }
}

const RegisterInput = z.object({
  kind: z.enum(["image", "video"]),
  url: z.url(),
  pathname: z.string().max(500),
  contentType: z.string().max(100),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  durationSeconds: z.number().int().nonnegative().nullable(),
  frameUrls: z.array(z.url()).max(10),
});

export async function registerMedia(profileId: string, input: z.input<typeof RegisterInput>) {
  const { user, profile } = await ownedProfile(profileId);
  const data = RegisterInput.parse(input);
  if (![data.url, ...data.frameUrls].every((u) => isOwnBlobUrl(u, user.id))) {
    throw new Error("Unexpected upload location");
  }
  const [row] = await getDb()
    .insert(media)
    .values({
      userId: user.id,
      profileId: profile.id,
      kind: data.kind,
      blobUrl: data.url,
      pathname: data.pathname,
      contentType: data.contentType,
      sizeBytes: data.sizeBytes,
      width: data.width,
      height: data.height,
      durationSeconds: data.durationSeconds,
      frameUrls: data.frameUrls,
    })
    .returning();
  return row;
}

export async function deleteMedia(profileId: string, mediaId: string) {
  const { profile } = await ownedProfile(profileId);
  const [row] = await getDb()
    .delete(media)
    .where(and(eq(media.id, mediaId), eq(media.profileId, profile.id)))
    .returning();
  if (row) await deleteMediaBlobs([row]);
  revalidatePath(`/profiles/${profile.id}`, "layout");
}

export async function updateAltText(profileId: string, mediaId: string, altText: string) {
  const { profile } = await ownedProfile(profileId);
  await getDb()
    .update(media)
    .set({ altText: altText.trim().slice(0, 1_000) || null })
    .where(and(eq(media.id, mediaId), eq(media.profileId, profile.id)));
  revalidatePath(`/profiles/${profile.id}`, "layout");
}
