"use server";

import { and, desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { media, profiles, sourcePosts } from "@/db/schema";
import { deleteMediaBlobs } from "@/lib/blob";
import { analyzeVoice, ClaudeError } from "@/lib/claude";
import { getOwnedProfile, requireUser } from "@/lib/dal";
import { contentHash } from "@/lib/hash";
import { IMPORT_BATCH_SIZE } from "@/lib/linkedin-import";
import { VoiceProfileSchema } from "@/lib/voice-schema";

export type ActionResult = { ok?: boolean; error?: string; message?: string };

async function ownedProfileOrThrow(profileId: string) {
  const user = await requireUser();
  const profile = await getOwnedProfile(user.id, profileId);
  if (!profile) throw new Error("Profile not found");
  return profile;
}

const path = (id: string) => `/profiles/${id}`;

/* ------------------------------- Import posts ------------------------------ */

const ImportBatch = z.object({
  source: z.enum(["linkedin_export", "pasted"]),
  posts: z
    .array(
      z.object({
        content: z.string().trim().min(1).max(10_000),
        postedAt: z.iso.datetime().nullable(),
        externalUrl: z.url().max(500).nullable(),
      }),
    )
    .min(1)
    .max(IMPORT_BATCH_SIZE),
});


/** Called in batches from the browser; duplicates (same text) are skipped. */
export async function importPosts(
  profileId: string,
  input: z.input<typeof ImportBatch>,
): Promise<{ inserted: number; skipped: number; error?: string }> {
  const profile = await ownedProfileOrThrow(profileId);
  const parsed = ImportBatch.safeParse(input);
  if (!parsed.success) {
    return { inserted: 0, skipped: 0, error: parsed.error.issues[0]?.message ?? "Invalid posts" };
  }
  const { source, posts } = parsed.data;
  const rows = posts.map((p) => ({
    profileId: profile.id,
    source,
    content: p.content,
    contentHash: contentHash(p.content),
    postedAt: p.postedAt ? new Date(p.postedAt) : null,
    externalUrl: p.externalUrl,
  }));
  const inserted = await getDb()
    .insert(sourcePosts)
    .values(rows)
    .onConflictDoNothing({ target: [sourcePosts.profileId, sourcePosts.contentHash] })
    .returning({ id: sourcePosts.id });

  revalidatePath(path(profile.id));
  return { inserted: inserted.length, skipped: rows.length - inserted.length };
}

/* ------------------------------- Manage posts ------------------------------ */

export async function setPostExcluded(profileId: string, postId: string, excluded: boolean) {
  const profile = await ownedProfileOrThrow(profileId);
  await getDb()
    .update(sourcePosts)
    .set({ excluded })
    .where(and(eq(sourcePosts.id, postId), eq(sourcePosts.profileId, profile.id)));
  revalidatePath(path(profile.id));
}

export async function deletePost(profileId: string, postId: string) {
  const profile = await ownedProfileOrThrow(profileId);
  await getDb()
    .delete(sourcePosts)
    .where(and(eq(sourcePosts.id, postId), eq(sourcePosts.profileId, profile.id)));
  revalidatePath(path(profile.id));
}

export async function deleteAllPosts(profileId: string) {
  const profile = await ownedProfileOrThrow(profileId);
  await getDb().delete(sourcePosts).where(eq(sourcePosts.profileId, profile.id));
  revalidatePath(path(profile.id));
}

/* ------------------------------ Profile details ---------------------------- */

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null);

const ProfileDetails = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  linkedinUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => v === "" || /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|company)\/[^/\s]+\/?/i.test(v),
      "Use a linkedin.com/in/… or linkedin.com/company/… URL",
    )
    .transform((v) => v || null),
  headline: optionalText(300),
  audience: optionalText(500),
  about: optionalText(5_000),
});

export async function updateProfileDetails(
  profileId: string,
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const profile = await ownedProfileOrThrow(profileId);
  const parsed = ProfileDetails.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  await getDb().update(profiles).set(parsed.data).where(eq(profiles.id, profile.id));
  revalidatePath(path(profile.id));
  return { ok: true, message: "Saved" };
}

export async function deleteProfile(profileId: string) {
  const profile = await ownedProfileOrThrow(profileId);
  // Rows cascade with the profile; the files in Blob storage have to be removed explicitly.
  const files = await getDb().select().from(media).where(eq(media.profileId, profile.id));
  await getDb().delete(profiles).where(eq(profiles.id, profile.id));
  await deleteMediaBlobs(files);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

/* -------------------------------- Voice profile ---------------------------- */

export async function buildVoiceProfile(profileId: string): Promise<ActionResult> {
  const profile = await ownedProfileOrThrow(profileId);
  const posts = await getDb()
    .select({ content: sourcePosts.content, postedAt: sourcePosts.postedAt })
    .from(sourcePosts)
    .where(and(eq(sourcePosts.profileId, profile.id), eq(sourcePosts.excluded, false)))
    // Undated (pasted) posts first: you chose them deliberately, so they're always
    // within the analysis cap. Then the most recent export posts.
    .orderBy(sql`${sourcePosts.postedAt} desc nulls first`, desc(sourcePosts.createdAt));

  try {
    const { voice, postCount, model } = await analyzeVoice(profile, posts);
    await getDb()
      .update(profiles)
      .set({
        voiceProfile: voice,
        voiceProfileUpdatedAt: new Date(),
        voiceProfilePostCount: postCount,
        voiceProfileModel: model,
      })
      .where(eq(profiles.id, profile.id));
  } catch (err) {
    if (err instanceof ClaudeError) return { error: err.message };
    console.error(err);
    return { error: "Something went wrong while analyzing. Please try again." };
  }
  revalidatePath(path(profile.id));
  return { ok: true, message: "Voice profile updated" };
}

/** Save manual edits to the voice profile (lists are one item per line). */
export async function saveVoiceProfile(
  profileId: string,
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const profile = await ownedProfileOrThrow(profileId);
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const list = (k: string) =>
    text(k)
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

  const candidate = {
    summary: text("summary"),
    tone: list("tone"),
    pointOfView: text("pointOfView"),
    hookPatterns: list("hookPatterns"),
    structure: text("structure"),
    length: text("length"),
    sentenceStyle: text("sentenceStyle"),
    formatting: {
      lineBreaks: text("formatting.lineBreaks"),
      emoji: text("formatting.emoji"),
      lists: text("formatting.lists"),
    },
    ctaPatterns: list("ctaPatterns"),
    hashtagHabits: {
      typicalCount: Number(text("hashtagHabits.typicalCount")) || 0,
      placement: text("hashtagHabits.placement"),
      favorites: list("hashtagHabits.favorites"),
    },
    topics: list("topics"),
    signaturePhrases: list("signaturePhrases"),
    avoid: list("avoid"),
  };
  const parsed = VoiceProfileSchema.safeParse(candidate);
  if (!parsed.success) return { error: "Invalid voice profile" };

  await getDb()
    .update(profiles)
    .set({ voiceProfile: parsed.data, voiceProfileUpdatedAt: new Date() })
    .where(eq(profiles.id, profile.id));
  revalidatePath(path(profile.id));
  return { ok: true, message: "Saved" };
}
