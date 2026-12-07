"use client";

import { useActionState, useState } from "react";
import { saveVoiceProfile, type ActionResult } from "@/app/profiles/[id]/actions";
import type { VoiceProfile } from "@/lib/voice-schema";
import { inputClass, primaryButton, secondaryButton } from "@/components/ui";

type Field =
  | { key: string; label: string; kind: "text"; get: (v: VoiceProfile) => string }
  | { key: string; label: string; kind: "list"; get: (v: VoiceProfile) => string[] };

const FIELDS: Field[] = [
  { key: "summary", label: "Summary", kind: "text", get: (v) => v.summary },
  { key: "tone", label: "Tone", kind: "list", get: (v) => v.tone },
  { key: "pointOfView", label: "Point of view", kind: "text", get: (v) => v.pointOfView },
  { key: "hookPatterns", label: "Opening hooks", kind: "list", get: (v) => v.hookPatterns },
  { key: "structure", label: "Structure", kind: "text", get: (v) => v.structure },
  { key: "length", label: "Length", kind: "text", get: (v) => v.length },
  { key: "sentenceStyle", label: "Sentence style", kind: "text", get: (v) => v.sentenceStyle },
  { key: "formatting.lineBreaks", label: "Line breaks", kind: "text", get: (v) => v.formatting.lineBreaks },
  { key: "formatting.emoji", label: "Emoji", kind: "text", get: (v) => v.formatting.emoji },
  { key: "formatting.lists", label: "Lists & symbols", kind: "text", get: (v) => v.formatting.lists },
  { key: "ctaPatterns", label: "Endings & CTAs", kind: "list", get: (v) => v.ctaPatterns },
  { key: "hashtagHabits.placement", label: "Hashtag placement", kind: "text", get: (v) => v.hashtagHabits.placement },
  { key: "hashtagHabits.favorites", label: "Favorite hashtags", kind: "list", get: (v) => v.hashtagHabits.favorites },
  { key: "topics", label: "Topics", kind: "list", get: (v) => v.topics },
  { key: "signaturePhrases", label: "Signature phrases", kind: "list", get: (v) => v.signaturePhrases },
  { key: "avoid", label: "Never does", kind: "list", get: (v) => v.avoid },
];

export function VoiceProfileView({ profileId, voice }: { profileId: string; voice: VoiceProfile }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<ActionResult, FormData>(
    async (prev, fd) => {
      const res = await saveVoiceProfile(profileId, prev, fd);
      if (res.ok) setEditing(false);
      return res;
    },
    {},
  );

  if (!editing) {
    return (
      <div className="space-y-4">
        <dl className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => {
            const value = f.get(voice);
            const empty = Array.isArray(value) ? value.length === 0 : !value;
            return (
              <div key={f.key} className={f.key === "summary" ? "sm:col-span-2" : ""}>
                <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  {f.label}
                  {f.key === "hashtagHabits.favorites" &&
                    ` · usually ${voice.hashtagHabits.typicalCount}`}
                </dt>
                <dd className="mt-1 text-sm">
                  {empty ? (
                    <span className="text-zinc-400">None</span>
                  ) : Array.isArray(value) ? (
                    <ul className="list-disc space-y-0.5 pl-5">
                      {value.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="whitespace-pre-wrap">{value}</p>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        <div className="flex items-center gap-3">
          <button type="button" className={secondaryButton} onClick={() => setEditing(true)}>
            Edit
          </button>
          {state.message && <span className="text-sm text-green-700 dark:text-green-400">{state.message}</span>}
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Lists are one item per line. Your edits are used as-is when generating posts.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const value = f.get(voice);
          const text = Array.isArray(value) ? value.join("\n") : value;
          return (
            <label key={f.key} className={`grid gap-1 ${f.key === "summary" ? "sm:col-span-2" : ""}`}>
              <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{f.label}</span>
              <textarea
                name={f.key}
                defaultValue={text}
                rows={Math.min(8, Math.max(2, text.split("\n").length + 1))}
                className={inputClass}
              />
            </label>
          );
        })}
        <label className="grid gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Typical hashtag count
          </span>
          <input
            name="hashtagHabits.typicalCount"
            type="number"
            min={0}
            max={30}
            defaultValue={voice.hashtagHabits.typicalCount}
            className={inputClass}
          />
        </label>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className={secondaryButton} onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
