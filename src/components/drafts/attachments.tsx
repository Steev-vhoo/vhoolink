"use client";

import { useState, useTransition } from "react";
import { updateAltText } from "@/app/profiles/[id]/media-actions";
import type { Media } from "@/db/schema";
import { inputClass, secondaryButton } from "@/components/ui";

export function Attachments({ profileId, items }: { profileId: string; items: Media[] }) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div>
        <h2 className="text-sm font-medium">Attachments</h2>
        <p className="text-xs text-zinc-500">
          Add these to your LinkedIn post. Paste the alt text into LinkedIn&apos;s &quot;Alternative text&quot; field for each photo.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {items.map((m, i) => (
          <AttachmentItem key={m.id} profileId={profileId} item={m} index={i} />
        ))}
      </ul>
    </section>
  );
}

function AttachmentItem({ profileId, item, index }: { profileId: string; item: Media; index: number }) {
  const [alt, setAlt] = useState(item.altText ?? "");
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dirty = alt !== (item.altText ?? "");

  return (
    <li className="space-y-2">
      <a href={item.blobUrl} target="_blank" rel="noreferrer" className="relative block overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800">
        {item.frameUrls[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.frameUrls[0]} alt={alt} className="aspect-video w-full object-cover" />
        ) : (
          <span className="flex aspect-video items-center justify-center text-sm text-zinc-500">Video</span>
        )}
        {item.kind === "video" && (
          <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
            ▶ {item.durationSeconds ? `${item.durationSeconds}s` : "video"}
          </span>
        )}
      </a>
      <label className="grid gap-1">
        <span className="text-xs text-zinc-500">
          {item.kind === "image" ? `Alt text, photo ${index + 1}` : "Video description"}
        </span>
        <textarea value={alt} onChange={(e) => setAlt(e.target.value)} rows={3} className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryButton}
          onClick={async () => {
            await navigator.clipboard.writeText(alt);
            setSaved("Copied");
          }}
        >
          Copy alt text
        </button>
        {dirty && (
          <button
            type="button"
            disabled={pending}
            className={secondaryButton}
            onClick={() =>
              start(async () => {
                await updateAltText(profileId, item.id, alt);
                setSaved("Saved");
              })
            }
          >
            {pending ? "Saving…" : "Save"}
          </button>
        )}
        <a href={`${item.blobUrl}?download=1`} className={secondaryButton}>
          Download
        </a>
        {saved && <span className="text-xs text-green-700 dark:text-green-400">{saved}</span>}
      </div>
    </li>
  );
}
