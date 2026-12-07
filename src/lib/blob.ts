import "server-only";
import { del } from "@vercel/blob";
import type { Media } from "@/db/schema";

/** Delete the original and the model's copies from Vercel Blob. Never throws. */
export async function deleteMediaBlobs(items: Pick<Media, "blobUrl" | "frameUrls">[]) {
  const urls = items.flatMap((m) => [m.blobUrl, ...m.frameUrls]);
  if (urls.length === 0 || !process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await del(urls);
  } catch (err) {
    console.error("Failed to delete blobs", err);
  }
}
