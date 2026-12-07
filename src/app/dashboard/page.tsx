import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/auth";
import { CreateProfileForm } from "@/components/create-profile-form";
import { listProfiles, requireUser } from "@/lib/dal";

export default function DashboardPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-10 px-6 py-10">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">PostVoice</h1>
        <Suspense fallback={<div className="h-8 w-32" />}>
          <UserMenu />
        </Suspense>
      </header>

      <section className="space-y-4">
        <h2 className="text-lg font-medium">Your voices</h2>
        <Suspense fallback={<ProfilesSkeleton />}>
          <ProfileList />
        </Suspense>
      </section>

      <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 className="text-lg font-medium">Add a profile</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            A person or company page whose writing style PostVoice will learn.
            Then open it to import posts and build its voice profile.
          </p>
        </div>
        <CreateProfileForm />
      </section>
    </main>
  );
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-zinc-600 dark:text-zinc-400">
        {user.name ?? user.email}
      </span>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/" });
        }}
      >
        <button className="rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          Sign out
        </button>
      </form>
    </div>
  );
}

async function ProfileList() {
  const user = await requireUser();
  const rows = await listProfiles(user.id);

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        No profiles yet. Add your own LinkedIn profile below to get started.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
      {rows.map((p) => (
        <li key={p.id} className="flex items-start justify-between gap-4 p-4">
          <div className="min-w-0">
            <Link href={`/profiles/${p.id}`} className="font-medium hover:underline">
              {p.name}
            </Link>
            {p.headline && (
              <p className="truncate text-sm text-zinc-600 dark:text-zinc-400">
                {p.headline}
              </p>
            )}
            {p.linkedinUrl && (
              <a
                href={p.linkedinUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-blue-700 hover:underline dark:text-blue-400"
              >
                {p.linkedinUrl.replace(/^https:\/\/(www\.)?/, "")}
              </a>
            )}
          </div>
          <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs capitalize text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {p.kind}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ProfilesSkeleton() {
  return (
    <div className="h-20 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
  );
}
