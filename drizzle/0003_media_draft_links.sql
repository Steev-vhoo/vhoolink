CREATE TABLE "draft_media" (
	"draft_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "draft_media_draft_id_media_id_pk" PRIMARY KEY("draft_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "media" DROP CONSTRAINT "media_draft_id_drafts_id_fk";
--> statement-breakpoint
DROP INDEX "media_user_idx";--> statement-breakpoint
DROP INDEX "media_draft_idx";--> statement-breakpoint
ALTER TABLE "media" ALTER COLUMN "frame_urls" SET DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "media" ALTER COLUMN "frame_urls" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_media" ADD CONSTRAINT "draft_media_draft_id_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_media" ADD CONSTRAINT "draft_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "draft_media_media_idx" ON "draft_media" USING btree ("media_id");--> statement-breakpoint
ALTER TABLE "media" DROP COLUMN "draft_id";