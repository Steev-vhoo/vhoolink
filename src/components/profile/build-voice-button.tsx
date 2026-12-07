"use client";

import { useState, useTransition } from "react";
import { buildVoiceProfile } from "@/app/profiles/[id]/actions";
import { primaryButton } from "@/components/ui";

export function BuildVoiceButton({
  profileId,
  hasVoice,
  disabled,
}: {
  profileId: string;
  hasVoice: boolean;
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ error?: string; message?: string } | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending || disabled}
        className={primaryButton}
        onClick={() =>
          startTransition(async () => {
            setResult(null);
            setResult(await buildVoiceProfile(profileId));
          })
        }
      >
        {pending ? "Analyzing your posts…" : hasVoice ? "Rebuild voice profile" : "Build voice profile"}
      </button>
      {pending && (
        <span className="text-sm text-zinc-500">This usually takes under a minute.</span>
      )}
      {result?.error && <span className="text-sm text-red-600">{result.error}</span>}
      {result?.message && !pending && (
        <span className="text-sm text-green-700 dark:text-green-400">{result.message}</span>
      )}
    </div>
  );
}
