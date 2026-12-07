import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { DraftList } from "@/components/drafts/draft-list";
import { LearnFromEditsButton } from "@/components/drafts/learn-button";
import { BuildVoiceButton } from "@/components/profile/build-voice-button";
import { ImportPanel } from "@/components/profile/import-panel";
import { ProfileDetailsForm } from "@/components/profile/profile-details-form";
import { VoiceProfileView } from "@/components/profile/voice-profile";
import { card, primaryButton, secondaryButton } from "@/components/ui";
import type { SourcePost } from "@/db/schema";
import { countUnappliedEdits, getOwnedProfile, listDrafts, listSourcePosts, requireUser } from "@/lib/dal";
import { deleteAllPosts, deletePost, deleteProfile, setPostExcluded } from "./actions";

// Voice analysis runs in a server action on this page and can take ~1 minute.
export const maxDuration = 300;

/** Fewer than this many posts gives a thin voice profile. */
const RECOMMENDED_POSTS = 10;
const POSTS_SHOWN = 200;

export default function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-6 py-10">
      <Link href="/dashboard" className="text-sm text-zinc-500 hover:underline">
        ← All profiles
      </Link>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />}>
        <ProfileView params={params} />
      </Suspense>
    </main>
  );
}

function fmtDate(d: Date | null) {
  return d
    ? d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
    : null;
}

async function ProfileView({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const profile = await getOwnedProfile(user.id, id);
  if (!profile) notFound();

  const [posts, recentDrafts, unappliedEdits] = await Promise.all([
    listSourcePosts(profile.id),
    listDrafts(profile.id, 5),
    countUnappliedEdits(profile.id),
  ]);
  const active = posts.filter((p) => !p.excluded);
  const voice = profile.voiceProfile;
  const newSinceAnalysis =
    voice && profile.voiceProfileUpdatedAt
      ? posts.filter((p) => p.createdAt > profile.voiceProfileUpdatedAt!).length
      : 0;

  return (
    <>
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{profile.name}</h1>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs capitalize text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {profile.kind}
          </span>
          {voice && (
            <Link href={`/profiles/${profile.id}/write`} className={`${primaryButton} ml-auto`}>
              Write a post
            </Link>
          )}
        </div>
        {profile.headline && <p className="text-zinc-600 dark:text-zinc-400">{profile.headline}</p>}
        {profile.linkedinUrl && (
          <a
            href={profile.linkedinUrl}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-blue-700 hover:underline dark:text-blue-400"
          >
            {profile.linkedinUrl.replace(/^https:\/\/(www\.)?/, "")}
          </a>
        )}
      </header>

      {/* ------------------------------ Voice ------------------------------ */}
      <section className={`${card} space-y-4`}>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">Voice profile</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {voice
              ? `Built from ${profile.voiceProfilePostCount ?? "?"} posts on ${fmtDate(profile.voiceProfileUpdatedAt)}.`
              : "Claude reads your posts and writes down how you write: hooks, rhythm, formatting, phrases, and what you never do."}
            {newSinceAnalysis > 0 &&
              ` ${newSinceAnalysis} post${newSinceAnalysis === 1 ? " was" : "s were"} added since. Rebuild to include ${newSinceAnalysis === 1 ? "it" : "them"}.`}
          </p>
          {active.length > 0 && active.length < RECOMMENDED_POSTS && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Tip: {RECOMMENDED_POSTS}+ posts give a much more accurate profile (you have {active.length}).
            </p>
          )}
        </div>
        <BuildVoiceButton profileId={profile.id} hasVoice={!!voice} disabled={active.length === 0} />
        {voice && <LearnFromEditsButton profileId={profile.id} count={unappliedEdits} />}
        {active.length === 0 && (
          <p className="text-sm text-zinc-500">Import some posts below first.</p>
        )}
        {voice && (
          <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <VoiceProfileView key={profile.voiceProfileUpdatedAt?.toISOString()} profileId={profile.id} voice={voice} />
          </div>
        )}
      </section>

      {/* ------------------------------ Drafts ----------------------------- */}
      {voice && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">Recent drafts</h2>
            <Link href={`/profiles/${profile.id}/write`} className="text-sm text-blue-700 hover:underline dark:text-blue-400">
              {recentDrafts.length ? "All drafts →" : "Write your first post →"}
            </Link>
          </div>
          {recentDrafts.length > 0 && <DraftList profileId={profile.id} drafts={recentDrafts} />}
        </section>
      )}

      {/* ------------------------------ Posts ------------------------------ */}
      <section className={`${card} space-y-5`}>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">Posts</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {posts.length === 0
              ? "No posts yet."
              : `${posts.length} imported, ${active.length} used for learning.`}{" "}
            Exclude posts that don&apos;t sound like you (shared or ghostwritten ones).
          </p>
        </div>
        <ImportPanel profileId={profile.id} />
        {posts.length > 0 && (
          <PostList profileId={profile.id} posts={posts.slice(0, POSTS_SHOWN)} total={posts.length} />
        )}
      </section>

      {/* ----------------------------- Details ----------------------------- */}
      <section className={`${card} space-y-4`}>
        <h2 className="text-lg font-medium">Profile details</h2>
        <ProfileDetailsForm profile={profile} />
      </section>

      <section className="flex flex-wrap gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
        {posts.length > 0 && (
          <form action={deleteAllPosts.bind(null, profile.id)}>
            <ConfirmButton
              message={`Delete all ${posts.length} posts from this profile?`}
              className={`${secondaryButton} text-red-700 dark:text-red-400`}
            >
              Delete all posts
            </ConfirmButton>
          </form>
        )}
        <form action={deleteProfile.bind(null, profile.id)}>
          <ConfirmButton
            message={`Delete ${profile.name}, its posts and its voice profile? This cannot be undone.`}
            className={`${secondaryButton} text-red-700 dark:text-red-400`}
          >
            Delete profile
          </ConfirmButton>
        </form>
      </section>
    </>
  );
}

function PostList({ profileId, posts, total }: { profileId: string; posts: SourcePost[]; total: number }) {
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {posts.map((p) => (
          <li key={p.id} className={`space-y-2 p-3 ${p.excluded ? "opacity-50" : ""}`}>
            <details>
              <summary className="cursor-pointer list-none text-sm">
                <span className="line-clamp-3 whitespace-pre-wrap">{p.content}</span>
              </summary>
              <p className="mt-2 whitespace-pre-wrap text-sm">{p.content}</p>
            </details>
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
              {fmtDate(p.postedAt) && <span>{fmtDate(p.postedAt)}</span>}
              <span>{p.source === "linkedin_export" ? "LinkedIn export" : p.source === "pasted" ? "Pasted" : "Written with Vhoolink"}</span>
              <span>{p.content.split(/\s+/).filter(Boolean).length} words</span>
              {p.externalUrl && (
                <a href={p.externalUrl} target="_blank" rel="noreferrer" className="hover:underline">
                  View on LinkedIn
                </a>
              )}
              <form action={setPostExcluded.bind(null, profileId, p.id, !p.excluded)} className="ml-auto">
                <button className="hover:underline">{p.excluded ? "Include" : "Exclude"}</button>
              </form>
              <form action={deletePost.bind(null, profileId, p.id)}>
                <button className="text-red-700 hover:underline dark:text-red-400">Delete</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      {total > posts.length && (
        <p className="text-xs text-zinc-500">
          Showing the {posts.length} most recent of {total}.
        </p>
      )}
    </div>
  );
}
