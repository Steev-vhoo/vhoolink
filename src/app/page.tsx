import { redirect } from "next/navigation";
import { Suspense } from "react";
import { enabledProviders, signIn } from "@/auth";
import { getCurrentUser } from "@/lib/dal";

const ERRORS: Record<string, string> = {
  AccessDenied: "That account isn't on the allowlist (ALLOWED_EMAILS).",
  Configuration: "Auth is misconfigured. Check the server logs and env vars.",
};

export default function Home(props: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">PostVoice</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Brain-dump an idea. Get a LinkedIn post that sounds like you.
        </p>
      </div>
      <Suspense fallback={<div className="h-10" />}>
        <SignIn searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function SignIn({
  searchParams,
}: {
  searchParams: PageProps<"/">["searchParams"];
}) {
  if (await getCurrentUser()) redirect("/dashboard");

  const { error } = await searchParams;
  const errorKey = typeof error === "string" ? error : undefined;
  const providers = enabledProviders();

  return (
    <div className="space-y-3">
      {errorKey && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {ERRORS[errorKey] ?? "Sign-in failed. Please try again."}
        </p>
      )}
      {providers.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          No sign-in provider configured. Set AUTH_GITHUB_ID and
          AUTH_GITHUB_SECRET (see README).
        </p>
      )}
      {providers.map((p) => (
        <form
          key={p.id}
          action={async () => {
            "use server";
            await signIn(p.id, { redirectTo: "/dashboard" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Continue with {p.name}
          </button>
        </form>
      ))}
    </div>
  );
}
