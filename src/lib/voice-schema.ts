import { z } from "zod";

/**
 * Structured description of how a profile writes on LinkedIn.
 * Claude fills this in from real posts (structured output), and the user can edit it.
 * Kept free of numeric/length constraints so it maps cleanly onto structured outputs.
 */
export const VoiceProfileSchema = z.object({
  summary: z
    .string()
    .describe("2-4 sentences: who this writer sounds like and what makes their voice recognizable."),
  tone: z.array(z.string()).describe("3-6 specific tone descriptors, each with a short qualifier."),
  pointOfView: z.string().describe("Person/perspective used, and how personal the writing gets."),
  hookPatterns: z
    .array(z.string())
    .describe("How posts typically open, each pattern with a short real example."),
  structure: z.string().describe("How a typical post is organized from first line to last."),
  length: z.string().describe("Typical post length in words/lines and how it varies by topic."),
  sentenceStyle: z.string().describe("Sentence length, rhythm, vocabulary level, use of fragments."),
  formatting: z.object({
    lineBreaks: z.string().describe("Paragraphing and white-space habits."),
    emoji: z.string().describe("Whether, how often and which emoji are used."),
    lists: z.string().describe("Use of bullets, numbered lists, arrows or symbols."),
  }),
  ctaPatterns: z.array(z.string()).describe("How posts end: questions, calls to action, sign-offs."),
  hashtagHabits: z.object({
    typicalCount: z.number().describe("Typical number of hashtags per post (0 if none)."),
    placement: z.string().describe("Where hashtags go (inline, end, none)."),
    favorites: z.array(z.string()).describe("Hashtags this writer actually uses, with the # sign."),
  }),
  topics: z.array(z.string()).describe("Recurring themes and subject areas."),
  signaturePhrases: z
    .array(z.string())
    .describe("Words or phrases this writer actually uses repeatedly, quoted verbatim from the posts."),
  avoid: z
    .array(z.string())
    .describe("Things this writer never does, including generic LinkedIn/AI clichés absent from their posts."),
});

export type VoiceProfile = z.infer<typeof VoiceProfileSchema>;
