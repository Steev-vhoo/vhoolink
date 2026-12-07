"use client";

import { useState, useTransition } from "react";
import { learnFromEdits } from "@/app/profiles/[id]/drafts/actions";
import { useElapsed } from "@/components/drafts/write-form";
import { secondaryButton } from "@/components/ui";

export function LearnFromEditsButton({ profileId, count }: { profileId: string; count: number }) {
  const [pending, start] = useTransition();
  const elapsed = useElapsed(pending);
  const [result, setResult] = useState<{ error?: string; changes?: string[] } | null>(null);

  // Stays mounted after a successful run (count drops to 0) so the changes remain visible.
  if (count === 0 && !result) return null;

  return (
    <div className="space-y-2 rounded-md bg-blue-50 p-3 text-sm dark:bg-blue-950/40">
      <div className="flex flex-wrap items-center gap-3">
        <span>
          {count > 0
            ? `You've edited ${count} approved draft${count === 1 ? "" : "s"}. Update your voice profile from those edits?`
            : "Voice profile updated from your edits."}
        </span>
        {count > 0 && (
        <button
          type="button"
          disabled={pending}
          className={secondaryButton}
          onClick={() =>
            start(async () => {
              const res = await learnFromEdits(profileId);
              setResult(res.ok ? { changes: res.changes } : { error: res.error });
            })
          }
        >
          {pending ? `Learning… ${elapsed}s` : "Learn from my edits"}
        </button>
        )}
      </div>
      {result?.error && <p className="text-red-600">{result.error}</p>}
      {result?.changes && (
        <div>
          {result.changes.length === 0 ? (
            <p>No clear pattern yet, so the profile is unchanged.</p>
          ) : (
            <ul className="list-disc pl-5">
              {result.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
