"use client";

import { useState, useTransition } from "react";
import { importPosts } from "@/app/profiles/[id]/actions";
import {
  IMPORT_BATCH_SIZE,
  parseLinkedInFile,
  splitPastedPosts,
  type ParsedPost,
} from "@/lib/linkedin-import";
import { inputClass, primaryButton } from "@/components/ui";

type Source = "linkedin_export" | "pasted";
const MAX_BATCH_CHARS = 400_000; // stay well under the 1 MB server-action body limit

function batches(posts: ParsedPost[]): ParsedPost[][] {
  const out: ParsedPost[][] = [];
  let cur: ParsedPost[] = [];
  let chars = 0;
  for (const p of posts) {
    if (cur.length && (cur.length >= IMPORT_BATCH_SIZE || chars + p.content.length > MAX_BATCH_CHARS)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(p);
    chars += p.content.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

export function ImportPanel({ profileId }: { profileId: string }) {
  const [tab, setTab] = useState<Source>("linkedin_export");
  const [parsed, setParsed] = useState<ParsedPost[] | null>(null);
  const [pasted, setPasted] = useState("");
  const [status, setStatus] = useState<{ kind: "info" | "error" | "ok"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    setParsed(null);
    setStatus(null);
    if (!file) return;
    try {
      const posts = await parseLinkedInFile(file);
      setParsed(posts);
      setStatus(
        posts.length
          ? { kind: "info", text: `Found ${posts.length} posts with text.` }
          : { kind: "error", text: "No posts with text found in that file." },
      );
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : "Could not read that file." });
    }
  }

  function runImport(source: Source, posts: ParsedPost[]) {
    startTransition(async () => {
      let inserted = 0;
      let skipped = 0;
      const chunks = batches(posts);
      for (const [i, chunk] of chunks.entries()) {
        setStatus({ kind: "info", text: `Importing… ${i + 1}/${chunks.length}` });
        const res = await importPosts(profileId, { source, posts: chunk });
        if (res.error) {
          setStatus({ kind: "error", text: res.error });
          return;
        }
        inserted += res.inserted;
        skipped += res.skipped;
      }
      setStatus({
        kind: "ok",
        text: `Imported ${inserted} post${inserted === 1 ? "" : "s"}${skipped ? ` (${skipped} already there)` : ""}.`,
      });
      setParsed(null);
      if (source === "pasted") setPasted("");
    });
  }

  const pastedPosts = tab === "pasted" ? splitPastedPosts(pasted) : [];
  const tabClass = (t: Source) =>
    `rounded-md px-3 py-1.5 text-sm ${tab === t ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button type="button" className={tabClass("linkedin_export")} onClick={() => setTab("linkedin_export")}>
          LinkedIn export
        </button>
        <button type="button" className={tabClass("pasted")} onClick={() => setTab("pasted")}>
          Paste posts
        </button>
      </div>

      {tab === "linkedin_export" ? (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
            <li>
              On LinkedIn: <b>Me → Settings &amp; Privacy → Data privacy → Get a copy of your data</b>.
            </li>
            <li>
              Choose <b>Posts</b> (or the full archive) and request it. LinkedIn emails a download link.
            </li>
            <li>
              Upload the <b>.zip</b> here, or just the <b>Shares.csv</b> inside it. It&apos;s read in your
              browser; only the post text is saved.
            </li>
          </ol>
          <input
            type="file"
            accept=".zip,.csv"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:py-1.5 file:text-sm dark:file:bg-zinc-800"
          />
          {parsed && parsed.length > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => runImport("linkedin_export", parsed)}
              className={primaryButton}
            >
              Import {parsed.length} posts
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Paste one or more posts. Put a line with just <code>---</code> between posts.
          </p>
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={10}
            placeholder={"First post…\n---\nSecond post…"}
            className={`${inputClass} font-mono`}
          />
          <button
            type="button"
            disabled={pending || pastedPosts.length === 0}
            onClick={() => runImport("pasted", pastedPosts)}
            className={primaryButton}
          >
            Import {pastedPosts.length || ""} post{pastedPosts.length === 1 ? "" : "s"}
          </button>
        </div>
      )}

      {status && (
        <p
          className={`text-sm ${
            status.kind === "error"
              ? "text-red-600"
              : status.kind === "ok"
                ? "text-green-700 dark:text-green-400"
                : "text-zinc-600 dark:text-zinc-400"
          }`}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}
