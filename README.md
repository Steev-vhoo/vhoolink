# Moi Voix

A personal app that learns how you write on LinkedIn and turns brain dumps into posts (with hashtags) in your voice.

**Status: phase 4.** Sign in with Google, import your posts, let Claude learn your voice, then turn brain dumps (plus optional photos or a video) into 3 draft posts with hashtags and alt text. Your edits teach it over time.

## Stack

- **Next.js 16** (App Router, Cache Components) + TypeScript + Tailwind CSS 4
- **Auth.js v5**: Google sign-in (LinkedIn sign-in optional), limited to the emails in `ALLOWED_EMAILS`
- **Postgres on Neon** + **Drizzle ORM**, with migrations in `drizzle/`
- **Vercel Blob** for photos and videos, uploaded straight from the browser
- **Claude Opus 5.5** through the Anthropic TypeScript SDK (streaming, structured output, server-side refusal fallback)
- **Vercel** hosting, with GitHub Actions CI (lint, type-check, migration check, build)

## Project layout

```
src/
  auth.ts                  Auth.js config (providers, allowlist, JWT sessions)
  db/schema.ts             All tables (Auth.js + profiles, source_posts, drafts, draft_edits, media)
  db/index.ts              Lazy Neon/Drizzle client
  lib/dal.ts               Data access layer: getCurrentUser / requireUser / queries
  app/page.tsx             Sign-in page
  app/dashboard/           Profiles list + "add profile" server action
  app/profiles/[id]/       Profile page: import posts, voice profile, details (+ server actions)
  app/profiles/[id]/write/ Brain dump → drafts, draft history
  app/profiles/[id]/drafts/[draftId]/  Edit, choose, copy, regenerate a set of drafts
  lib/linkedin-import.ts   Browser-side parsing of the export ZIP / Shares.csv / pasted posts
  lib/claude.ts            Claude calls: voice analysis, post generation, learning from edits
  lib/text-match.ts        Picks example posts for a brain dump; flags copied phrasing
  lib/media-client.ts      Browser: downscaled photo copies, video frames, Blob uploads
  app/api/media/upload/    Issues upload tokens (signed-in user, own folder, allowed types/sizes)
  lib/voice-schema.ts      Zod schema for the voice profile
  app/api/auth/[...nextauth]/route.ts
drizzle/                   SQL migrations (generated, committed)
scripts/vercel-build.sh    Runs migrations on production deploys, then builds
```

## Local setup

1. **Install**
   ```bash
   npm install
   ```
2. **Database**: create a free project at [neon.tech](https://neon.tech), or set up Vercel first (step "Deploy" below) and copy its `DATABASE_URL`.
3. **Google OAuth client**: in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), go to **APIs & Services**.
   - Set up the **OAuth consent screen**. Choose **External**, and add yourself as a test user (or publish the app).
   - Go to **Credentials → Create credentials → OAuth client ID → Web application**.
   - Under **Authorized redirect URIs**, add `http://localhost:3000/api/auth/callback/google` and `https://<your-app>.vercel.app/api/auth/callback/google`. One client can serve both local and production.
4. **Env vars**
   ```bash
   cp .env.example .env.local
   npx auth secret        # writes AUTH_SECRET into .env.local
   ```
   Fill in `DATABASE_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS` (your Google account email), and `ANTHROPIC_API_KEY`.
5. **Create tables, then run**
   ```bash
   npm run db:migrate
   npm run dev
   ```

## Deploy to Vercel

1. Push this repo to GitHub, then in Vercel choose **Add New → Project** and import it.
2. **Storage → Create → Neon Postgres** and connect it to the project. This sets `DATABASE_URL` for you. For photo and video uploads, also add **Storage → Create → Blob** (public access), which sets `BLOB_READ_WRITE_TOKEN`.
3. Add the env vars `AUTH_SECRET`, `ALLOWED_EMAILS`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `ANTHROPIC_API_KEY`. Make sure the Google client lists your Vercel callback URL (`https://<your-app>.vercel.app/api/auth/callback/google`).
4. Deploy. Production builds run `drizzle-kit migrate` before `next build`, so the schema stays current. Preview builds skip migrations unless `MIGRATE_ON_BUILD=1` is set, which is useful when previews get their own Neon branch.

## Importing your posts

1. On LinkedIn, go to **Me → Settings & Privacy → Data privacy → Get a copy of your data**, pick **Posts** (or the full archive) and request it. LinkedIn emails a download link, sometimes within minutes, sometimes up to a day later.
2. On a profile page, upload the `.zip` (or just `Shares.csv` from inside it). The file is read in your browser, and only post text, dates and links are saved. Reposts with no text of your own are skipped, and importing again never creates duplicates.
3. Or paste posts, with a line containing only `---` between them.
4. Exclude any posts that don't sound like you, then choose **Build voice profile**.

Voice analysis sends your profile details and up to 80 posts (pasted posts first, then the most recent) to Claude. One run costs roughly $0.05–0.20 depending on how many posts you have. You can edit the result; generation will use your edited version.

## Writing posts

1. On a profile with a voice profile, choose **Write a post**.
2. Brain-dump the idea. Rough notes are fine. Pick a length, and optionally add instructions such as "end with a link to the webinar".
3. Claude writes **3 drafts with different angles**, each with hashtags. It only uses facts from your brain dump: no invented numbers, stories or quotes.
4. On each draft you can edit the text, remove or add hashtags, and see the character count and the line shown before LinkedIn's "…see more". A warning appears if a draft reuses a long phrase from one of your past posts.
5. **Copy post** copies the text with the hashtags. **Use this draft** saves it as your chosen version, then **Mark as posted** once it's on LinkedIn.
6. Not happy? Say what to change and choose **Write 3 new drafts**. The earlier set stays in your history.

**Photos and video.** On the write page, attach up to 9 photos or one video (JPEG, PNG, WebP or GIF; MP4, MOV or WebM; up to 20 MB per photo and 200 MB per video). Files go straight from your browser to Vercel Blob. Claude looks at a downscaled copy of each photo, or 4 still frames from a video (it can't hear the audio). It writes the post to go with them, and adds alt text you can edit, copy into LinkedIn, or download along with the file. Regenerating keeps the same attachments. Uploads you haven't used yet stay on the write page until you remove them.

Blob URLs are public but unguessable, because each one carries a long random suffix. Anyone with the link can open the file, so don't upload anything you wouldn't post. Some phone videos (HEVC `.mov`) can't be decoded by every browser. They still upload, but Claude won't see their frames.

**How it learns.** A draft you choose becomes an example for future drafts. If you edited it first, the profile page offers **Learn from my edits**, which updates your voice profile from the before/after pairs and lists what changed.

**Under the hood.** Each generation sends your voice profile (prompt-cached), 5 example posts (the 3 most relevant to the brain dump plus the most recent) and your brain dump to Claude Opus 5.5 at high effort. Expect 20–60 seconds and roughly $0.05–0.10 per set of drafts.

## Changing the schema

Edit `src/db/schema.ts`, then:

```bash
npm run db:generate   # writes a new SQL file in drizzle/
npm run db:migrate    # applies it to DATABASE_URL
```

Commit the generated SQL. CI fails if the schema and migrations don't match.

## Roadmap

1. ✅ Foundation: app, auth, schema, Vercel
2. ✅ Profile and voice: import the LinkedIn data export (`Shares.csv`) or pasted posts, then build the voice profile with Claude
3. ✅ Generation: brain dump in, 3 drafts with hashtags; edits feed back into the voice profile
4. ✅ Media: photo and video uploads (Vercel Blob), video frames, alt text
5. Next ideas: show drafts as they're written, video transcription, publish through LinkedIn's Share API, scheduling
