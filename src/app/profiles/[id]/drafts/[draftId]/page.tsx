import Link from "next/link";
import { and, eq, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Attachments } from "@/components/drafts/attachments";
import { DraftEditor } from "@/components/drafts/draft-editor";
import { secondaryButton } from "@/components/ui";
import { getDb } from "@/db";
import { sourcePosts } from "@/db/schema";
import { getOwnedDraft, listDraftMedia, requireUser } from "@/lib/dal";
import { findReusedPhrase } from "@/lib/text-match";
import { deleteDraft, setDraftStatus } from "../actions";

// "Write 3 new drafts" runs a server action on this page.
export const maxDuration = 300;

type Params = Promise<{ id: string; draftId: string }>;

export default function DraftPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-6 py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />}>
        <Draft params={params} />
      </Suspense>
    </main>
  );
}

const LENGTH_LABEL = { match: "usual length", short: "short", medium: "medium", long: "long" } as const;

async function Draft({ params }: { params: Params }) {
  const [{ id, draftId }, user] = await Promise.all([params, requireUser()]);
  const found = await getOwnedDraft(user.id, id, draftId);
  if (!found) notFound();
  const { profile, draft } = found;

  // Flag drafts that copy long runs of words from the author's real posts.
  const attachments = await listDraftMedia(draft.id);
  const pastPosts = await getDb()
    .select({ content: sourcePosts.content })
    .from(sourcePosts)
    .where(and(eq(sourcePosts.profileId, profile.id), ne(sourcePosts.source, "approved_draft")));
  const reused = draft.variants.map((v) => findReusedPhrase(v.text, pastPosts));

  const back = `/profiles/${profile.id}/write`;

  return (
    <>
      <div className="space-y-1">
        <Link href={back} className="text-sm text-zinc-500 hover:underline">
          ← Write a post
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Drafts for {profile.name}</h1>
        <p className="text-sm text-zinc-500">
          {draft.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
          {draft.options && ` · ${LENGTH_LABEL[draft.options.length]}`}
          {draft.status === "posted" && " · Posted"}
          {draft.status === "archived" && " · Archived"}
        </p>
      </div>

      <details className="rounded-md border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <summary className="cursor-pointer font-medium">Your brain dump</summary>
        <p className="mt-2 whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{draft.brainDump}</p>
        {draft.options?.instructions && (
          <p className="mt-2 text-zinc-500">Instructions: {draft.options.instructions}</p>
        )}
      </details>

      <Attachments profileId={profile.id} items={attachments} />

      <DraftEditor
        profileId={profile.id}
        draftId={draft.id}
        variants={draft.variants}
        reused={reused}
        selectedVariant={draft.selectedVariant}
        finalText={draft.finalText}
        finalHashtags={draft.hashtags}
      />

      <div className="flex flex-wrap gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
        {draft.finalText && draft.status !== "posted" && (
          <form action={setDraftStatus.bind(null, profile.id, draft.id, "posted")}>
            <button className={secondaryButton}>Mark as posted</button>
          </form>
        )}
        {draft.status === "posted" && (
          <form action={setDraftStatus.bind(null, profile.id, draft.id, "approved")}>
            <button className={secondaryButton}>Unmark posted</button>
          </form>
        )}
        {draft.status !== "archived" ? (
          <form action={setDraftStatus.bind(null, profile.id, draft.id, "archived")}>
            <button className={secondaryButton}>Archive</button>
          </form>
        ) : (
          <form action={setDraftStatus.bind(null, profile.id, draft.id, draft.finalText ? "approved" : "draft")}>
            <button className={secondaryButton}>Unarchive</button>
          </form>
        )}
        <form action={deleteDraftAndReturn.bind(null, profile.id, draft.id)}>
          <ConfirmButton message="Delete these drafts?" className={`${secondaryButton} text-red-700 dark:text-red-400`}>
            Delete
          </ConfirmButton>
        </form>
      </div>
    </>
  );
}

async function deleteDraftAndReturn(profileId: string, draftId: string) {
  "use server";
  await deleteDraft(profileId, draftId);
  redirect(`/profiles/${profileId}/write`);
}
