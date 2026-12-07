"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveDraft, regenerateDraft } from "@/app/profiles/[id]/drafts/actions";
import { useElapsed } from "@/components/drafts/write-form";
import { inputClass, primaryButton, secondaryButton } from "@/components/ui";
import type { DraftVariant } from "@/db/schema";

const MAX = 3000;
const FOLD = 210; // roughly where LinkedIn cuts the post off with "…see more"

type Props = {
  profileId: string;
  draftId: string;
  variants: DraftVariant[];
  reused: (string | null)[];
  selectedVariant: number | null;
  finalText: string | null;
  finalHashtags: string[];
};

export function DraftEditor(props: Props) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regenerating, startRegen] = useTransition();
  const elapsed = useElapsed(regenerating);

  return (
    <div className="space-y-6">
      {props.variants.map((v, i) => (
        <VariantCard
          key={i}
          index={i}
          variant={v}
          reused={props.reused[i]}
          approved={props.selectedVariant === i}
          initialText={props.selectedVariant === i && props.finalText ? props.finalText : v.text}
          initialTags={props.selectedVariant === i ? props.finalHashtags : v.hashtags}
          profileId={props.profileId}
          draftId={props.draftId}
        />
      ))}

      <div className="space-y-3 rounded-lg border border-dashed border-zinc-300 p-4 dark:border-zinc-700">
        <p className="text-sm font-medium">Not quite right?</p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder="Optional: what to change, e.g. less formal, open with the number, shorter"
          className={inputClass}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={regenerating}
            className={secondaryButton}
            onClick={() =>
              startRegen(async () => {
                setRegenError(null);
                const res = await regenerateDraft(props.profileId, props.draftId, note);
                if (res.ok) router.push(`/profiles/${props.profileId}/drafts/${res.draftId}`);
                else setRegenError(res.error);
              })
            }
          >
            {regenerating ? "Writing new drafts…" : "Write 3 new drafts"}
          </button>
          {regenerating && <span className="text-sm text-zinc-500">{elapsed}s</span>}
          {regenError && <span className="text-sm text-red-600">{regenError}</span>}
        </div>
        <p className="text-xs text-zinc-500">This draft stays in your history.</p>
      </div>
    </div>
  );
}

function VariantCard({
  index,
  variant,
  reused,
  approved,
  initialText,
  initialTags,
  profileId,
  draftId,
}: {
  index: number;
  variant: DraftVariant;
  reused: string | null;
  approved: boolean;
  initialText: string;
  initialTags: string[];
  profileId: string;
  draftId: string;
}) {
  const [text, setText] = useState(initialText);
  const [tags, setTags] = useState(initialTags);
  const [newTag, setNewTag] = useState("");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ error?: string; ok?: string } | null>(null);
  const [saving, startSave] = useTransition();

  const full = tags.length ? `${text.trimEnd()}\n\n${tags.join(" ")}` : text;
  const over = full.length > MAX;
  const edited = text !== initialText || tags.join(" ") !== initialTags.join(" ");

  function addTag() {
    const body = newTag.trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (body && !tags.some((t) => t.toLowerCase() === `#${body}`.toLowerCase())) setTags([...tags, `#${body}`]);
    setNewTag("");
  }

  async function copy() {
    await navigator.clipboard.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <article
      className={`space-y-3 rounded-lg border bg-white p-5 dark:bg-zinc-900 ${
        approved ? "border-green-600 ring-1 ring-green-600" : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <header className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">
          Draft {index + 1} <span className="font-normal text-zinc-500">· {variant.angle}</span>
        </h3>
        {approved && (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-950 dark:text-green-300">
            Chosen
          </span>
        )}
      </header>

      <textarea
        aria-label={`Draft ${index + 1} text`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.min(22, Math.max(8, text.split("\n").length + 2))}
        className={`${inputClass} leading-relaxed`}
      />

      <div className="flex flex-wrap items-center gap-2">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-950 dark:text-blue-300">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
              ×
            </button>
          </span>
        ))}
        <input
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
          onBlur={addTag}
          placeholder="+ hashtag"
          className="w-28 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs outline-none focus:border-zinc-300 dark:focus:border-zinc-700"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span className={over ? "font-medium text-red-600" : ""}>
          {full.length.toLocaleString()} / {MAX.toLocaleString()} characters
        </span>
        <span>Shown before “see more”: “{text.slice(0, FOLD).split("\n").filter(Boolean)[0]?.slice(0, 80)}…”</span>
      </div>

      {reused && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          Reuses wording from one of your past posts: “{reused}”. Consider rephrasing.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className={secondaryButton}>
          {copied ? "Copied!" : "Copy post"}
        </button>
        <button
          type="button"
          disabled={saving || over || (approved && !edited)}
          className={primaryButton}
          onClick={() =>
            startSave(async () => {
              setMessage(null);
              const res = await approveDraft(profileId, draftId, { variantIndex: index, text, hashtags: tags });
              setMessage(res.ok ? { ok: edited ? "Saved. Your edits will help Moi Voix learn." : "Saved." } : { error: res.error });
            })
          }
        >
          {saving ? "Saving…" : approved ? (edited ? "Save changes" : "Chosen") : "Use this draft"}
        </button>
        {message?.ok && <span className="text-sm text-green-700 dark:text-green-400">{message.ok}</span>}
        {message?.error && <span className="text-sm text-red-600">{message.error}</span>}
      </div>
    </article>
  );
}
