"use client";

import { useState } from "react";
import { deleteMedia, registerMedia } from "@/app/profiles/[id]/media-actions";
import type { Media } from "@/db/schema";
import { processAndUpload } from "@/lib/media-client";
import { checkMediaMix, IMAGE_TYPES, VIDEO_TYPES } from "@/lib/media-limits";

type Uploading = { key: string; name: string; pct: number };

export function MediaPicker({
  profileId,
  userId,
  enabled,
  items,
  onChange,
}: {
  profileId: string;
  userId: string;
  enabled: boolean;
  items: Media[];
  onChange: (next: Media[] | ((prev: Media[]) => Media[])) => void;
}) {
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [messages, setMessages] = useState<string[]>([]);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    const kinds = list.map((f) => (f.type.startsWith("video/") ? "video" : "image") as "image" | "video");
    const mixError = checkMediaMix([...items.map((m) => m.kind), ...kinds]);
    if (mixError) {
      setMessages([mixError]);
      return;
    }
    setMessages([]);
    await Promise.all(
      list.map(async (file, i) => {
        const key = `${Date.now()}-${i}`;
        setUploading((u) => [...u, { key, name: file.name, pct: 0 }]);
        try {
          const processed = await processAndUpload(file, userId, (pct) =>
            setUploading((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))),
          );
          const { warning, url, ...rest } = processed;
          const row = await registerMedia(profileId, { ...rest, url });
          onChange((prev) => [...prev, row]);
          if (warning) setMessages((m) => [...m, `${file.name}: ${warning}`]);
        } catch (e) {
          setMessages((m) => [...m, e instanceof Error ? e.message : `${file.name}: upload failed`]);
        } finally {
          setUploading((u) => u.filter((x) => x.key !== key));
        }
      }),
    );
  }

  async function remove(m: Media) {
    onChange((prev) => prev.filter((x) => x.id !== m.id));
    await deleteMedia(profileId, m.id);
  }

  if (!enabled) {
    return (
      <p className="text-xs text-zinc-500">
        Photo and video uploads need a Vercel Blob store (BLOB_READ_WRITE_TOKEN). See the README.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium">Photos or video (optional)</span>
      <div className="flex flex-wrap gap-2">
        {items.map((m) => (
          <figure key={m.id} className="group relative h-24 w-24 overflow-hidden rounded-md border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800">
            {m.frameUrls[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.frameUrls[0]} alt={m.altText ?? ""} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-xs text-zinc-500">Video</span>
            )}
            {m.kind === "video" && (
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-white">
                ▶ {m.durationSeconds ? `${m.durationSeconds}s` : "video"}
              </span>
            )}
            <button
              type="button"
              onClick={() => remove(m)}
              aria-label="Remove attachment"
              className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs text-white"
            >
              ×
            </button>
          </figure>
        ))}
        {uploading.map((u) => (
          <div key={u.key} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-zinc-300 p-1 text-center text-[10px] text-zinc-500 dark:border-zinc-700">
            <span className="line-clamp-2 break-all">{u.name}</span>
            <span>{Math.round(u.pct)}%</span>
          </div>
        ))}
        <label className="flex h-24 w-24 cursor-pointer items-center justify-center rounded-md border border-dashed border-zinc-300 text-xs text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
          + Add
          <input
            type="file"
            multiple
            accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")}
            className="sr-only"
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <p className="text-xs text-zinc-500">
        Up to 9 photos or one video. Claude looks at them (a few still frames for video) and writes alt text.
      </p>
      {messages.map((m, i) => (
        <p key={i} className="text-xs text-amber-700 dark:text-amber-400">
          {m}
        </p>
      ))}
    </div>
  );
}
