ALTER TABLE "draft_edits" ADD COLUMN "applied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "options" jsonb;