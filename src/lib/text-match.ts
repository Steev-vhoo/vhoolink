/**
 * Lightweight text matching for choosing example posts and spotting copied phrasing.
 * No embeddings: word overlap is good enough for a personal archive of a few hundred posts.
 */

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its " +
    "just me my not of on or our out over she so than that the their them then there these they this to too up us was we " +
    "were what when where which who why will with would you your about after all also am any because before being both " +
    "each few more most no nor only other own same some such very s t don now get got like one really much many make"
  ).split(" "),
);

function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

function keywords(text: string): Set<string> {
  return new Set(words(text).filter((w) => w.length > 2 && !STOPWORDS.has(w)));
}

/** Share of the brain dump's keywords that appear in the post (0..1). */
function relevance(query: Set<string>, post: string): number {
  if (query.size === 0) return 0;
  const k = keywords(post);
  let hit = 0;
  for (const w of query) if (k.has(w)) hit++;
  return hit / query.size;
}

/**
 * Pick few-shot examples: the most topically relevant posts, topped up with the
 * most recent ones, so the model sees both the subject matter and the current voice.
 * `posts` must be ordered most-recent first.
 */
export function pickExamples<T extends { content: string }>(
  posts: T[],
  brainDump: string,
  count = 5,
  relevantCount = 3,
): T[] {
  const query = keywords(brainDump);
  const scored = posts
    .map((p, i) => ({ p, i, score: relevance(query, p.content) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, relevantCount);
  const chosen = new Set(scored.map((x) => x.i));
  for (let i = 0; i < posts.length && chosen.size < count; i++) chosen.add(i);
  return [...chosen].sort((a, b) => a - b).map((i) => posts[i]);
}

/**
 * Returns the longest run of words (at least `minWords`) that a draft shares
 * verbatim with any past post, or null. Used to flag accidental copying.
 */
export function findReusedPhrase(
  draft: string,
  posts: { content: string }[],
  minWords = 8,
): string | null {
  const d = words(draft);
  if (d.length < minWords) return null;
  const shingles = new Set<string>();
  for (const p of posts) {
    const w = words(p.content);
    for (let i = 0; i + minWords <= w.length; i++) shingles.add(w.slice(i, i + minWords).join(" "));
  }
  let best: [number, number] | null = null; // [start, length]
  let i = 0;
  while (i + minWords <= d.length) {
    if (shingles.has(d.slice(i, i + minWords).join(" "))) {
      let end = i + minWords;
      while (end < d.length && shingles.has(d.slice(end - minWords + 1, end + 1).join(" "))) end++;
      if (!best || end - i > best[1]) best = [i, end - i];
      i = end;
    } else i++;
  }
  return best ? d.slice(best[0], best[0] + best[1]).join(" ") : null;
}
