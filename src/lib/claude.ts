import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { VoiceProfileSchema, type VoiceProfile } from "@/lib/voice-schema";

export const VOICE_MODEL = "claude-opus-5-5";

/** Most recent posts sent for analysis, and the per-post character cap. */
const MAX_POSTS = 80;
const MAX_CHARS_PER_POST = 3_000;

let _client: Anthropic | undefined;
function client() {
  // Reads ANTHROPIC_API_KEY from the environment.
  _client ??= new Anthropic();
  return _client;
}

export class VoiceAnalysisError extends Error {}

const SYSTEM_PROMPT = `You are a writing-style analyst. You study a person's or company's real LinkedIn posts and produce a precise, evidence-based description of their voice, so that new posts can be written that are indistinguishable from theirs.

How to analyze:
- Base every observation on the posts provided. Prefer concrete, checkable statements ("opens with a one-line contrarian claim, then a blank line") over vague labels ("engaging", "professional").
- Where a field asks for examples or phrases, quote them verbatim from the posts. Never invent phrases the writer did not use.
- Notice what is absent as well as what is present: if the writer never uses emoji, hashtags, bullet lists, rhetorical questions or common LinkedIn clichés ("I'm thrilled to announce", "Agree?", "Here's the thing"), record that under "avoid".
- If the posts vary a lot, describe the dominant pattern and mention the main variation.
- If there are only a few posts, still fill every field, but say in the summary that the profile is based on a small sample.
- Describe the voice, not the person's opinions. Do not judge the quality of the writing.`;

type PostInput = { content: string; postedAt: Date | null };
type ProfileContext = {
  name: string;
  kind: "person" | "company";
  headline: string | null;
  about: string | null;
  audience: string | null;
};

function buildUserMessage(profile: ProfileContext, posts: PostInput[]) {
  const ctx = [
    `<profile kind="${profile.kind}">`,
    `Name: ${profile.name}`,
    profile.headline && `Headline: ${profile.headline}`,
    profile.audience && `Target audience: ${profile.audience}`,
    profile.about && `About:\n${profile.about}`,
    `</profile>`,
  ]
    .filter(Boolean)
    .join("\n");

  const postsXml = posts
    .map((p, i) => {
      const date = p.postedAt ? ` date="${p.postedAt.toISOString().slice(0, 10)}"` : "";
      return `<post index="${i + 1}"${date}>\n${p.content.slice(0, MAX_CHARS_PER_POST)}\n</post>`;
    })
    .join("\n\n");

  return `${ctx}\n\n<posts count="${posts.length}">\n${postsXml}\n</posts>\n\nAnalyze the voice in these posts and return the voice profile.`;
}

export async function analyzeVoice(
  profile: ProfileContext,
  allPosts: PostInput[],
): Promise<{ voice: VoiceProfile; postCount: number; model: string }> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new VoiceAnalysisError("ANTHROPIC_API_KEY is not set on the server.");
  }
  const posts = allPosts.slice(0, MAX_POSTS);
  if (posts.length === 0) {
    throw new VoiceAnalysisError("Import some posts first.");
  }

  try {
    const stream = client().beta.messages.stream({
      model: VOICE_MODEL,
      max_tokens: 16_000,
      // If a safety classifier declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "high",
        format: betaZodOutputFormat(VoiceProfileSchema),
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserMessage(profile, posts) }],
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      throw new VoiceAnalysisError(
        "Claude declined to analyze these posts. Try excluding any unusual posts and run it again.",
      );
    }
    if (message.stop_reason === "max_tokens") {
      throw new VoiceAnalysisError("The analysis was cut off. Please try again.");
    }
    const parsed = VoiceProfileSchema.safeParse(message.parsed_output);
    if (!parsed.success) {
      throw new VoiceAnalysisError("Claude returned an unexpected format. Please try again.");
    }
    return { voice: parsed.data, postCount: posts.length, model: message.model };
  } catch (err) {
    if (err instanceof VoiceAnalysisError) throw err;
    if (err instanceof Anthropic.AuthenticationError) {
      throw new VoiceAnalysisError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new VoiceAnalysisError("Rate limited by the Anthropic API. Wait a minute and retry.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic API error", err.status, err.message);
      throw new VoiceAnalysisError(`Anthropic API error (${err.status ?? "network"}). Please retry.`);
    }
    throw err;
  }
}
