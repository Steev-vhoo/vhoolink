import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DraftList } from "@/components/drafts/draft-list";
import { WriteForm } from "@/components/drafts/write-form";
import { card } from "@/components/ui";
import { getOwnedProfile, listDrafts, listUnattachedMedia, requireUser } from "@/lib/dal";

// Generation runs in a server action on this page.
export const maxDuration = 300;

export default function WritePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-6 py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />}>
        <Write params={params} />
      </Suspense>
    </main>
  );
}

async function Write({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const profile = await getOwnedProfile(user.id, id);
  if (!profile) notFound();
  const [drafts, unattached] = await Promise.all([listDrafts(profile.id), listUnattachedMedia(profile.id)]);

  return (
    <>
      <div className="space-y-1">
        <Link href={`/profiles/${profile.id}`} className="text-sm text-zinc-500 hover:underline">
          ← {profile.name}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Write a post</h1>
      </div>

      <section className={card}>
        {profile.voiceProfile ? (
          <WriteForm
            profileId={profile.id}
            userId={user.id}
            uploadsEnabled={!!process.env.BLOB_READ_WRITE_TOKEN}
            initialMedia={unattached}
          />
        ) : (
          <p className="text-sm">
            Build the voice profile first, so drafts sound like {profile.name}.{" "}
            <Link href={`/profiles/${profile.id}`} className="text-blue-700 hover:underline dark:text-blue-400">
              Go to the profile
            </Link>
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">History</h2>
        <DraftList profileId={profile.id} drafts={drafts} />
      </section>
    </>
  );
}
