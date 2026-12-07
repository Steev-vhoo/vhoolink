/**
 * Browser-side parsing of LinkedIn data. Runs in the client so the (often large)
 * export ZIP never has to be uploaded; only post text is sent to the server.
 */
import { unzipSync, strFromU8 } from "fflate";
import Papa from "papaparse";

export type ParsedPost = {
  content: string;
  postedAt: string | null; // ISO string
  externalUrl: string | null;
};

export const MAX_POST_CHARS = 10_000;
/** Posts sent per server-action call (keeps each request well under the 1 MB body limit). */
export const IMPORT_BATCH_SIZE = 100;

function cleanText(raw: string): string {
  let s = raw.replace(/\r\n?/g, "\n").trim();
  // Some exports wrap the whole commentary in an extra pair of quotes.
  if (s.length > 1 && s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1).trim();
  return s.replace(/""/g, '"').slice(0, MAX_POST_CHARS);
}

/** LinkedIn exports dates like "2024-03-05 14:22:10" (UTC). */
function parseDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw.trim().replace(" ", "T") + (raw.includes("Z") ? "" : "Z"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Parse Shares.csv (columns: Date, ShareLink, ShareCommentary, SharedUrl, MediaUrl, Visibility). */
export function parseSharesCsv(csv: string): ParsedPost[] {
  const { data } = Papa.parse<Record<string, string>>(csv.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
  });
  const posts: ParsedPost[] = [];
  for (const row of data) {
    const text = cleanText(row.ShareCommentary ?? "");
    if (!text) continue; // reposts without commentary
    posts.push({
      content: text,
      postedAt: parseDate(row.Date),
      externalUrl: row.ShareLink?.trim() || null,
    });
  }
  return posts;
}

/** Accept either the full export .zip or Shares.csv on its own. */
export async function parseLinkedInFile(file: File): Promise<ParsedPost[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    return parseSharesCsv(await file.text());
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const files = unzipSync(bytes, {
    filter: (f) => /(^|\/)shares\.csv$/i.test(f.name),
  });
  const name = Object.keys(files)[0];
  if (!name) {
    throw new Error(
      "No Shares.csv found in this ZIP. Make sure the export includes Posts/Shares.",
    );
  }
  return parseSharesCsv(strFromU8(files[name]));
}

/** Pasted posts are separated by a line containing only --- */
export function splitPastedPosts(text: string): ParsedPost[] {
  return text
    .split(/^\s*-{3,}\s*$/m)
    .map((p) => cleanText(p))
    .filter(Boolean)
    .map((content) => ({ content, postedAt: null, externalUrl: null }));
}
