"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { generateDraft } from "@/app/profiles/[id]/drafts/actions";
import { MediaPicker } from "@/components/drafts/media-picker";
import { inputClass, primaryButton } from "@/components/ui";
import type { Media } from "@/db/schema";

const LENGTHS = [
  { value: "match", label: "My usual length" },
  { value: "short", label: "Short" },
  { value: "medium", label: "Medium" },
  { value: "long", label: "Long" },
] as const;

/** Elapsed seconds while a long request runs, so the wait doesn't feel stuck. */
export function useElapsed(active: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const t = setInterval(() => setS(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => {
      clearInterval(t);
      setS(0);
    };
  }, [active]);
  return s;
}

export function WriteForm({
  profileId,
  userId,
  uploadsEnabled,
  initialMedia,
}: {
  profileId: string;
  userId: string;
  uploadsEnabled: boolean;
  initialMedia: Media[];
}) {
  const [attachments, setAttachments] = useState<Media[]>(initialMedia);
  const router = useRouter();
  const [brainDump, setBrainDump] = useState("");
  const [length, setLength] = useState<(typeof LENGTHS)[number]["value"]>("match");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const elapsed = useElapsed(pending);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await generateDraft(profileId, {
        brainDump,
        length,
        instructions,
        mediaIds: attachments.map((m) => m.id),
      });
      if (res.ok) router.push(`/profiles/${profileId}/drafts/${res.draftId}`);
      else setError(res.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="grid gap-1">
        <span className="text-sm font-medium">Brain dump</span>
        <textarea
          value={brainDump}
          onChange={(e) => setBrainDump(e.target.value)}
          rows={10}
          required
          placeholder={
            "Messy is fine. What happened, what you think about it, any numbers, names or a line you want to keep.\n\ne.g. closed our first enterprise customer after 9 months. almost gave up in month 6. what worked: stopped pitching features, started sending them a weekly note on what we learned from their users. lesson: patience + useful follow-ups > clever decks"
          }
          className={inputClass}
        />
        <span className="text-xs text-zinc-500">
          Only what you write here is used for facts. Claude won&apos;t invent numbers or stories.
        </span>
      </label>
      <MediaPicker
        profileId={profileId}
        userId={userId}
        enabled={uploadsEnabled}
        items={attachments}
        onChange={setAttachments}
      />
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <label className="grid gap-1">
          <span className="text-sm font-medium">Length</span>
          <select value={length} onChange={(e) => setLength(e.target.value as typeof length)} className={inputClass}>
            {LENGTHS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Extra instructions (optional)</span>
          <input
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            maxLength={500}
            placeholder="e.g. end with an invitation to our webinar on Friday"
            className={inputClass}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Writing 3 drafts…" : "Write drafts"}
        </button>
        {pending && (
          <span className="text-sm text-zinc-500">
            {elapsed}s · usually 20-60 seconds
          </span>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
