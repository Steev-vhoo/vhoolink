import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import type { VoiceProfile } from "../lib/voice-schema";

/* -------------------------------------------------------------------------- */
/*  Auth.js tables (shape required by @auth/drizzle-adapter)                  */
/* -------------------------------------------------------------------------- */

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/* -------------------------------------------------------------------------- */
/*  App tables                                                                */
/* -------------------------------------------------------------------------- */

export const profileKind = pgEnum("profile_kind", ["person", "company"]);
export const postSource = pgEnum("post_source", [
  "linkedin_export", // parsed from Shares.csv in the LinkedIn data export
  "pasted", // pasted in by the user
  "approved_draft", // a generated draft the user approved, fed back as an example
]);
export const draftStatus = pgEnum("draft_status", [
  "draft",
  "approved",
  "posted",
  "archived",
]);
export const mediaKind = pgEnum("media_kind", ["image", "video"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** A LinkedIn person or company page whose voice we learn. */
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: profileKind("kind").notNull().default("person"),
    name: text("name").notNull(),
    linkedinUrl: text("linkedin_url"),
    headline: text("headline"),
    about: text("about"),
    audience: text("audience"),
    voiceProfile: jsonb("voice_profile").$type<VoiceProfile>(),
    voiceProfileUpdatedAt: timestamp("voice_profile_updated_at", {
      withTimezone: true,
    }),
    /** How many posts the current voice profile was built from. */
    voiceProfilePostCount: integer("voice_profile_post_count"),
    voiceProfileModel: text("voice_profile_model"),
    ...timestamps,
  },
  (t) => [index("profiles_user_idx").on(t.userId)],
);

/** Real posts used to learn the voice and as few-shot examples. */
export const sourcePosts = pgTable(
  "source_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    source: postSource("source").notNull(),
    content: text("content").notNull(),
    /** sha256 of normalized content, so re-importing an export doesn't duplicate. */
    contentHash: text("content_hash").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    externalUrl: text("external_url"),
    /** Excluded posts are kept but not used for learning. */
    excluded: boolean("excluded").notNull().default(false),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    index("source_posts_profile_idx").on(t.profileId),
    uniqueIndex("source_posts_profile_hash_uq").on(t.profileId, t.contentHash),
  ],
);

export type DraftVariant = {
  angle: string;
  text: string;
  hashtags: string[];
};

export type DraftOptions = {
  length: "match" | "short" | "medium" | "long";
  instructions: string | null;
};

/** One brain dump and the posts generated from it. */
export const drafts = pgTable(
  "drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    brainDump: text("brain_dump").notNull(),
    variants: jsonb("variants").$type<DraftVariant[]>().notNull().default([]),
    options: jsonb("options").$type<DraftOptions>(),
    selectedVariant: integer("selected_variant"),
    finalText: text("final_text"),
    hashtags: text("hashtags").array().notNull().default([]),
    status: draftStatus("status").notNull().default("draft"),
    model: text("model"),
    ...timestamps,
  },
  (t) => [index("drafts_profile_idx").on(t.profileId)],
);

/** User edits to a draft; the diff feeds back into the voice profile. */
export const draftEdits = pgTable(
  "draft_edits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => drafts.id, { onDelete: "cascade" }),
    before: text("before").notNull(),
    after: text("after").notNull(),
    /** When this edit was folded into the voice profile (null = not yet). */
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("draft_edits_draft_idx").on(t.draftId)],
);

/** Images and videos stored in Vercel Blob. */
export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: mediaKind("kind").notNull(),
    blobUrl: text("blob_url").notNull(),
    pathname: text("pathname").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    durationSeconds: integer("duration_seconds"),
    altText: text("alt_text"),
    /**
     * Downscaled JPEGs the model looks at: one for an image, a few evenly
     * spaced still frames for a video.
     */
    frameUrls: jsonb("frame_urls").$type<string[]>().notNull().default([]),
    transcript: text("transcript"),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("media_profile_idx").on(t.profileId)],
);

/** Which uploads belong to which set of drafts (regenerating reuses them). */
export const draftMedia = pgTable(
  "draft_media",
  {
    draftId: uuid("draft_id")
      .notNull()
      .references(() => drafts.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.draftId, t.mediaId] }), index("draft_media_media_idx").on(t.mediaId)],
);

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
export type SourcePost = typeof sourcePosts.$inferSelect;
export type Draft = typeof drafts.$inferSelect;
export type Media = typeof media.$inferSelect;
