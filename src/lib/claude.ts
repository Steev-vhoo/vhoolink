import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { DraftOptions, DraftVariant } from "@/db/schema";
import { VoiceProfileSchema, type VoiceProfile } from "@/lib/voice-schema";

export const MODEL = "claude-opus-5-5";

/** Most recent posts sent for voice analysis, and the per-post character cap. */
const MAX_POSTS = 80;
const MAX_CHARS_PER_POST = 3_000;
/** LinkedIn's post limit. */
export const LINKEDIN_MAX_CHARS = 3_000;

let _client: Anthropic | undefined;
function client() {
  // Reads ANTHROPIC_API_KEY from the environment.
  _client ??= new Anthropic();
  return _client;
}

/** An error whose message is safe and useful to show in the UI. */
export class ClaudeError extends Error {}

type ProfileContext = {
  name: string;
  kind: "person" | "company";
  headline: string | null;
  about: string | null;
  audience: string | null;
};

function profileXml(profile: ProfileContext) {
  return [
    `<profile kind="${profile.kind}">`,
    `Name: ${profile.name}`,
    profile.headline && `Headline: ${profile.headline}`,
    profile.audience && `Target audience: ${profile.audience}`,
    profile.about && `About:\n${profile.about}`,
    `</profile>`,
  ]
    .filter(Boolean)
    .join("\n");
}

function postsXml(posts: { content: string; postedAt?: Date | null }[]) {
  return posts
    .map((p, i) => {
      const date = p.postedAt ? ` date="${p.postedAt.toISOString().slice(0, 10)}"` : "";
      return `<post index="${i + 1}"${date}>\n${p.content.slice(0, MAX_CHARS_PER_POST)}\n</post>`;
    })
    .join("\n\n");
}

/**
 * One structured-output call: streamed (long outputs never hit HTTP timeouts),
 * validated with Zod, with a server-side fallback model if a safety classifier declines.
 */
async function structuredCall<T extends z.ZodType>(opts: {
  schema: T;
  system: Anthropic.Beta.BetaTextBlockParam[];
  user: string | Anthropic.Beta.BetaContentBlockParam[];
  effort: "low" | "medium" | "high";
  what: string; // for error messages, e.g. "analyze these posts"
}): Promise<{ data: z.infer<T>; model: string }> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ClaudeError("ANTHROPIC_API_KEY is not set on the server.");
  }
  try {
    const stream = client().beta.messages.stream({
      model: MODEL,
      max_tokens: 16_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      throw new ClaudeError(`Claude declined to ${opts.what}. Try rephrasing and run it again.`);
    }
    if (message.stop_reason === "max_tokens") {
      throw new ClaudeError("The response was cut off. Please try again.");
    }
    const parsed = opts.schema.safeParse(message.parsed_output);
    if (!parsed.success) {
      throw new ClaudeError("Claude returned an unexpected format. Please try again.");
    }
    return { data: parsed.data, model: message.model };
  } catch (err) {
    if (err instanceof ClaudeError) throw err;
    if (err instanceof Anthropic.AuthenticationError) {
      throw new ClaudeError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new ClaudeError("Rate limited by the Anthropic API. Wait a minute and retry.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic API error", err.status, err.message);
      throw new ClaudeError(`Anthropic API error (${err.status ?? "network"}). Please retry.`);
    }
    throw err;
  }
}

/* ========================================================================== */
/*  Voice analysis                                                            */
/* ========================================================================== */

const ANALYSIS_PROMPT = `You are a writing-style analyst. You study a person's or company's real LinkedIn posts and produce a precise, evidence-based description of their voice, so that new posts can be written that are indistinguishable from theirs.

How to analyze:
- Base every observation on the posts provided. Prefer concrete, checkable statements ("opens with a one-line contrarian claim, then a blank line") over vague labels ("engaging", "professional").
- Where a field asks for examples or phrases, quote them verbatim from the posts. Never invent phrases the writer did not use.
- Notice what is absent as well as what is present: if the writer never uses emoji, hashtags, bullet lists, rhetorical questions or common LinkedIn clichés ("I'm thrilled to announce", "Agree?", "Here's the thing"), record that under "avoid".
- If the posts vary a lot, describe the dominant pattern and mention the main variation.
- If there are only a few posts, still fill every field, but say in the summary that the profile is based on a small sample.
- Describe the voice, not the person's opinions. Do not judge the quality of the writing.`;

export async function analyzeVoice(
  profile: ProfileContext,
  allPosts: { content: string; postedAt: Date | null }[],
): Promise<{ voice: VoiceProfile; postCount: number; model: string }> {
  const posts = allPosts.slice(0, MAX_POSTS);
  if (posts.length === 0) throw new ClaudeError("Import some posts first.");

  const { data, model } = await structuredCall({
    schema: VoiceProfileSchema,
    system: [{ type: "text", text: ANALYSIS_PROMPT }],
    user: `${profileXml(profile)}\n\n<posts count="${posts.length}">\n${postsXml(posts)}\n</posts>\n\nAnalyze the voice in these posts and return the voice profile.`,
    effort: "high",
    what: "analyze these posts",
  });
  return { voice: data, postCount: posts.length, model };
}

/* ========================================================================== */
/*  Post generation                                                           */
/* ========================================================================== */

export const VARIANT_COUNT = 3;

const GenerationSchema = z.object({
  variants: z
    .array(
      z.object({
        angle: z.string().describe("A few words naming this draft's angle, e.g. 'personal story'."),
        text: z.string().describe("The full post, ready to paste into LinkedIn, without the trailing hashtag block."),
        hashtags: z.array(z.string()).describe("Hashtags for this draft, each starting with #."),
      }),
    )
    .describe(`Exactly ${VARIANT_COUNT} drafts.`),
  attachmentDescriptions: z
    .array(z.string())
    .describe(
      "One per attachment, in order: alt text for a photo, or a one-sentence description for a video. Empty array if there are no attachments.",
    ),
});

const GENERATION_PROMPT = `You are a ghostwriter for one specific LinkedIn author. You turn their rough notes ("brain dump") into posts that read as if they wrote them themselves on a good day: their voice, their rhythm, their habits. Nobody reading it should suspect it was written with AI.

Voice:
- Follow the voice profile below closely: tone, point of view, hooks, structure, length, sentence style, formatting, endings, and especially the "avoid" list.
- The example posts show the voice in action. Use them for rhythm, line breaks and word choice, never for content. Do not reuse their sentences or distinctive phrases verbatim, beyond the author's short signature phrases.

Substance:
- Only use facts, numbers, names, events and opinions present in the brain dump. Never invent statistics, anecdotes, quotes, clients or results. If the brain dump is thin, write a shorter post rather than padding it.
- Keep the author's point of view and claims. You may sharpen and reorder them, not change them.

LinkedIn craft:
- The first one or two lines must work on their own: LinkedIn cuts the post off after about 200 characters ("…see more").
- Plain text only. LinkedIn does not render Markdown, so no **bold**, # headings or [links](url). Use line breaks the way the author does.
- Stay well under ${LINKEDIN_MAX_CHARS} characters.
- Unless the author does these things themselves, avoid: "I'm thrilled/humbled to announce", "In today's fast-paced world", "Let that sink in", "Here's the thing", "game-changer", "delve", "unlock", "leverage", "navigate the landscape", "It's not X, it's Y" constructions, forced lists of three, an engagement-bait question tacked onto the end, and emoji used as bullet points.

Drafts:
- Write exactly ${VARIANT_COUNT} drafts, each with a genuinely different angle (for example: personal story, practical lesson, contrarian take, behind-the-scenes, question to the audience). Choose angles that fit the brain dump and that this author plausibly uses.
- Hashtags: follow the author's hashtag habits (count and favorites). If they don't use hashtags, return 2-3 relevant ones anyway; the author decides whether to add them. Mix one or two broad tags with specific ones; no made-up or overly long tags. Put hashtags only in the hashtags field, not in the text, unless the author normally places them inline.

Attachments (when the author attaches photos or a video):
- The post will be published with them, so write text that goes with them: refer to what's visible where it helps (the event, the setting, the product, the moment), and don't narrate the image line by line.
- Videos are shown to you as a few still frames in order; you can't hear the audio.
- Never guess the names of people, places or brands that appear in them unless the brain dump names them.
- For each attachment, write alt text in "attachmentDescriptions": what a screen-reader user needs, in one or two plain sentences (for a video, a one-sentence description). Don't start with "Image of".`;

const LENGTH_GUIDE: Record<DraftOptions["length"], string> = {
  match: "Match the author's usual length from the voice profile.",
  short: "Short: roughly 40-90 words.",
  medium: "Medium: roughly 120-200 words.",
  long: "Long: roughly 250-400 words.",
};

export type GenerationAttachment = {
  kind: "image" | "video";
  durationSeconds: number | null;
  /** Publicly fetchable JPEGs: one for a photo, a few frames for a video. */
  frameUrls: string[];
};

export async function generatePosts(input: {
  profile: ProfileContext;
  attachments?: GenerationAttachment[];
  voice: VoiceProfile;
  examples: { content: string }[];
  brainDump: string;
  options: DraftOptions;
  /** For regeneration: what the author disliked about the previous drafts. */
  feedback?: { previous: DraftVariant[]; note: string | null };
}): Promise<{ variants: DraftVariant[]; attachmentDescriptions: string[]; model: string }> {
  // Stable per profile, so it is cached across generations (prompt caching).
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: GENERATION_PROMPT },
    {
      type: "text",
      text: `${profileXml(input.profile)}\n\n<voice_profile>\n${JSON.stringify(input.voice, null, 2)}\n</voice_profile>`,
      cache_control: { type: "ephemeral" },
    },
  ];

  const parts = [
    `<example_posts>\n${postsXml(input.examples)}\n</example_posts>`,
    `<brain_dump>\n${input.brainDump}\n</brain_dump>`,
    `Length: ${LENGTH_GUIDE[input.options.length]}`,
    input.options.instructions && `Extra instructions from the author: ${input.options.instructions}`,
  ];
  if (input.feedback) {
    parts.push(
      `<previous_drafts>\n${input.feedback.previous.map((v, i) => `<draft index="${i + 1}" angle="${v.angle}">\n${v.text}\n</draft>`).join("\n")}\n</previous_drafts>`,
      `The author wants new drafts. ${input.feedback.note ? `Their feedback: ${input.feedback.note}` : "Try noticeably different angles and openings."}`,
    );
  }
  const attachments = input.attachments ?? [];
  parts.push(
    `Write ${VARIANT_COUNT} drafts of a LinkedIn post from this brain dump.` +
      (attachments.length ? ` The post will be published with the ${attachments.length} attachment(s) shown above.` : ""),
  );

  // Images go before the text that refers to them.
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  attachments.forEach((a, i) => {
    const label =
      a.kind === "image"
        ? `Attachment ${i + 1}: photo`
        : `Attachment ${i + 1}: video${a.durationSeconds ? ` (${a.durationSeconds}s)` : ""}` +
          (a.frameUrls.length ? `, ${a.frameUrls.length} still frames in order` : ", frames unavailable");
    content.push({ type: "text", text: label });
    for (const url of a.frameUrls) content.push({ type: "image", source: { type: "url", url } });
  });
  content.push({ type: "text", text: parts.filter(Boolean).join("\n\n") });

  const { data, model } = await structuredCall({
    schema: GenerationSchema,
    system,
    user: content,
    effort: "high",
    what: "write this post",
  });

  const variants = data.variants.slice(0, VARIANT_COUNT).map((v) => ({
    angle: v.angle.trim(),
    text: v.text.trim(),
    hashtags: normalizeHashtags(v.hashtags),
  }));
  if (variants.length === 0) throw new ClaudeError("No drafts came back. Please try again.");
  const attachmentDescriptions = attachments.map((_, i) => data.attachmentDescriptions[i]?.trim() ?? "");
  return { variants, attachmentDescriptions, model };
}

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const body = raw.trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!body) continue;
    const tag = `#${body}`;
    if (seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

/* ========================================================================== */
/*  Learning from edits                                                       */
/* ========================================================================== */

const RefinementSchema = z.object({
  voice: VoiceProfileSchema,
  changes: z
    .array(z.string())
    .describe("Short plain-language list of what changed in the profile and why. Empty if nothing changed."),
});

const REFINE_PROMPT = `You maintain a voice profile that a ghostwriter uses to write LinkedIn posts for one author. The author has edited some generated drafts before approving them. Each edit shows what the ghostwriter wrote and what the author changed it to.

Update the voice profile so future drafts need fewer of these edits:
- Look for consistent patterns across edits: words or phrases the author removes or adds, changes to openings, endings, length, formatting, emoji or hashtags, tone shifts.
- Change only what the edits support. Keep everything else exactly as it is, including the wording of fields you don't need to touch.
- A one-off content correction (a fact, a name, a number) is not a style signal; ignore it.
- Add phrases the author consistently removes to "avoid". Add phrases they consistently introduce to "signaturePhrases" (verbatim).
- In "changes", list each change briefly. If the edits show no clear pattern, return the profile unchanged and an empty list.`;

export async function refineVoiceFromEdits(input: {
  voice: VoiceProfile;
  edits: { before: string; after: string }[];
}): Promise<{ voice: VoiceProfile; changes: string[]; model: string }> {
  if (input.edits.length === 0) throw new ClaudeError("No new edits to learn from.");
  const editsXml = input.edits
    .map(
      (e, i) =>
        `<edit index="${i + 1}">\n<generated>\n${e.before}\n</generated>\n<author_version>\n${e.after}\n</author_version>\n</edit>`,
    )
    .join("\n\n");

  const { data, model } = await structuredCall({
    schema: RefinementSchema,
    system: [{ type: "text", text: REFINE_PROMPT }],
    user: `<voice_profile>\n${JSON.stringify(input.voice, null, 2)}\n</voice_profile>\n\n<edits count="${input.edits.length}">\n${editsXml}\n</edits>\n\nReturn the updated voice profile and the list of changes.`,
    effort: "high",
    what: "learn from these edits",
  });
  return { voice: data.voice, changes: data.changes, model };
}
