import "server-only";
import { createHash } from "node:crypto";

/** Hash of normalized post text, used to de-duplicate source posts. */
export function contentHash(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
  return createHash("sha256").update(normalized).digest("hex");
}
