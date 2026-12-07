"use server";

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { draftEdits, drafts, profiles, sourcePosts, type DraftOptions } from "@/db/schema";
import {
  ClaudeError,
  generatePosts,
  LINKEDIN_MAX_CHARS,
  normalizeHashtags,
  refineVoiceFromEdits,
} from "@/lib/claude";
import { getOwnedDraft, getOwnedProfile, requireUser } from "@/lib/dal";
import { contentHash } from "@/lib/hash";
import { pickExamples } from "@/lib/text-match";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function owned(profileId: string) {
  const user = await requireUser();
  const profile = await getOwnedProfile(user.id, profileId);
  if (!profile) throw new Error("Profile not found");
  return profile;
}

async function ownedDraft(profileId: string, draftId: string) {
  const user = await requireUser();
  const found = await getOwnedDraft(user.id, profileId, draftId);
  if (!found) throw new Error("Draft not found");
  return found;
}

function failure(err: unknown): { ok: false; error: string } {
  if (err instanceof ClaudeError) return { ok: false, error: err.message };
  console.error(err);
  return { ok: false, error: "Something went wrong. Please try again." };
}

/** Learning posts for a profile, most recent first (undated pasted posts first). */
async function learningPosts(profileId: string) {
  return getDb()
    .select({ content: sourcePosts.content, postedAt: sourcePosts.postedAt })
    .from(sourcePosts)
    .where(and(eq(sourcePosts.profileId, profileId), eq(sourcePosts.excluded, false)))
    .orderBy(desc(sourcePosts.postedAt), desc(sourcePosts.createdAt));
}

/* -------------------------------- Generate -------------------------------- */

const GenerateInput = z.object({
  brainDump: z.string().trim().min(10, "Write a little more: a sentence or two at least.").max(8_000),
  length: z.enum(["match", "short", "medium", "long"]),
  instructions: z.string().trim().max(500).transform((v) => v || null),
});

async function runGeneration(
  profile: Awaited<ReturnType<typeof owned>>,
  brainDump: string,
  options: DraftOptions,
  feedback?: Parameters<typeof generatePosts>[0]["feedback"],
) {
  if (!profile.voiceProfile) throw new ClaudeError("Build the voice profile first.");
  const posts = await learningPosts(profile.id);
  const examples = pickExamples(posts, brainDump);
  const { variants, model } = await generatePosts({
    profile,
    voice: profile.voiceProfile,
    examples,
    brainDump,
    options,
    feedback,
  });
  const [draft] = await getDb()
    .insert(drafts)
    .values({ profileId: profile.id, brainDump, options, variants, model })
    .returning({ id: drafts.id });
  revalidatePath(`/profiles/${profile.id}`);
  revalidatePath(`/profiles/${profile.id}/write`);
  return draft.id;
}

export async function generateDraft(
  profileId: string,
  input: z.input<typeof GenerateInput>,
): Promise<Result<{ draftId: string }>> {
  const parsed = GenerateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const profile = await owned(profileId);
    const { brainDump, ...options } = parsed.data;
    return { ok: true, draftId: await runGeneration(profile, brainDump, options) };
  } catch (err) {
    return failure(err);
  }
}

/** New set of drafts from the same brain dump, steered by feedback. Keeps the old draft. */
export async function regenerateDraft(
  profileId: string,
  draftId: string,
  note: string,
): Promise<Result<{ draftId: string }>> {
  try {
    const { profile, draft } = await ownedDraft(profileId, draftId);
    const options: DraftOptions = draft.options ?? { length: "match", instructions: null };
    const newId = await runGeneration(profile, draft.brainDump, options, {
      previous: draft.variants,
      note: note.trim().slice(0, 500) || null,
    });
    return { ok: true, draftId: newId };
  } catch (err) {
    return failure(err);
  }
}

/* --------------------------------- Approve -------------------------------- */

const ApproveInput = z.object({
  variantIndex: z.number().int().min(0).max(9),
  text: z.string().trim().min(1, "The post is empty.").max(LINKEDIN_MAX_CHARS, `LinkedIn allows ${LINKEDIN_MAX_CHARS} characters.`),
  hashtags: z.array(z.string().max(100)).max(30),
});

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Save the chosen variant as the final post. If the author edited it, the
 * before/after pair is stored for "learn from my edits", and the final text
 * becomes an example post for future drafts.
 */
export async function approveDraft(
  profileId: string,
  draftId: string,
  input: z.input<typeof ApproveInput>,
): Promise<Result> {
  const parsed = ApproveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { variantIndex, text, hashtags } = parsed.data;
  try {
    const { profile, draft } = await ownedDraft(profileId, draftId);
    const variant = draft.variants[variantIndex];
    if (!variant) return { ok: false, error: "That draft no longer exists." };
    const db = getDb();

    // Replace anything recorded by an earlier approval of this draft.
    await db.delete(draftEdits).where(and(eq(draftEdits.draftId, draft.id), isNull(draftEdits.appliedAt)));
    if (draft.finalText) {
      await db
        .delete(sourcePosts)
        .where(
          and(
            eq(sourcePosts.profileId, profile.id),
            eq(sourcePosts.source, "approved_draft"),
            eq(sourcePosts.contentHash, contentHash(draft.finalText)),
          ),
        );
    }

    if (normalize(text) !== normalize(variant.text)) {
      await db.insert(draftEdits).values({ draftId: draft.id, before: variant.text, after: text });
    }
    await db
      .insert(sourcePosts)
      .values({ profileId: profile.id, source: "approved_draft", content: text, contentHash: contentHash(text) })
      .onConflictDoNothing({ target: [sourcePosts.profileId, sourcePosts.contentHash] });

    await db
      .update(drafts)
      .set({
        selectedVariant: variantIndex,
        finalText: text,
        hashtags: normalizeHashtags(hashtags),
        status: draft.status === "posted" ? "posted" : "approved",
      })
      .where(eq(drafts.id, draft.id));

    revalidatePath(`/profiles/${profile.id}`);
    revalidatePath(`/profiles/${profile.id}/drafts/${draft.id}`);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

export async function setDraftStatus(
  profileId: string,
  draftId: string,
  status: "draft" | "approved" | "posted" | "archived",
) {
  const { profile, draft } = await ownedDraft(profileId, draftId);
  await getDb().update(drafts).set({ status }).where(eq(drafts.id, draft.id));
  revalidatePath(`/profiles/${profile.id}`);
  revalidatePath(`/profiles/${profile.id}/write`);
  revalidatePath(`/profiles/${profile.id}/drafts/${draft.id}`);
}

export async function deleteDraft(profileId: string, draftId: string) {
  const { profile, draft } = await ownedDraft(profileId, draftId);
  await getDb().delete(drafts).where(eq(drafts.id, draft.id));
  revalidatePath(`/profiles/${profile.id}`);
  revalidatePath(`/profiles/${profile.id}/write`);
}

/* ---------------------------- Learn from edits ---------------------------- */

const MAX_EDITS_PER_RUN = 20;

export async function learnFromEdits(profileId: string): Promise<Result<{ changes: string[] }>> {
  try {
    const profile = await owned(profileId);
    if (!profile.voiceProfile) return { ok: false, error: "Build the voice profile first." };
    const db = getDb();
    const edits = await db
      .select({ id: draftEdits.id, before: draftEdits.before, after: draftEdits.after })
      .from(draftEdits)
      .innerJoin(drafts, eq(draftEdits.draftId, drafts.id))
      .where(and(eq(drafts.profileId, profile.id), isNull(draftEdits.appliedAt)))
      .orderBy(asc(draftEdits.createdAt))
      .limit(MAX_EDITS_PER_RUN);

    const { voice, changes, model } = await refineVoiceFromEdits({ voice: profile.voiceProfile, edits });
    await db
      .update(profiles)
      .set({ voiceProfile: voice, voiceProfileUpdatedAt: new Date(), voiceProfileModel: model })
      .where(eq(profiles.id, profile.id));
    await db
      .update(draftEdits)
      .set({ appliedAt: new Date() })
      .where(inArray(draftEdits.id, edits.map((e) => e.id)));

    revalidatePath(`/profiles/${profile.id}`);
    return { ok: true, changes };
  } catch (err) {
    return failure(err);
  }
}
