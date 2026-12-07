import { redirect } from "next/navigation";
import { Suspense } from "react";
import { enabledProviders, missingConfig, signIn } from "@/auth";
import { getCurrentUser } from "@/lib/dal";

const ERRORS: Record<string, string> = {
  AccessDenied: "That account isn't on the allowlist (ALLOWED_EMAILS).",
  Configuration: "Auth is misconfigured. Check the server logs and env vars.",
};

export default function Home(props: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Vhoolink</h1>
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
  const missing = missingConfig();
  // Signing in needs the database (to create your user record).
  const providers = missing.includes("DATABASE_URL") ? [] : enabledProviders();

  return (
    <div className="space-y-3">
      {errorKey && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {ERRORS[errorKey] ?? "Sign-in failed. Please try again."}
        </p>
      )}
      {missing.length > 0 && (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          <p className="font-medium">Setup incomplete. Missing environment variables:</p>
          <ul className="mt-1 list-disc pl-5 font-mono text-xs">
            {missing.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          <p className="mt-1">Add them in Vercel → Settings → Environment Variables, then redeploy.</p>
        </div>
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
