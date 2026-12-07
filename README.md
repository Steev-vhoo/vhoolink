# PostVoice

A personal app that learns how you write on LinkedIn and turns brain dumps into posts (with hashtags) in your voice.

**Status: phase 2.** Sign in, add profiles, import posts (LinkedIn data export or paste), and have Claude build an editable voice profile. Generating posts comes in phase 3.

## Stack

- **Next.js 16** (App Router, Cache Components) + TypeScript + Tailwind CSS 4
- **Auth.js v5**: GitHub sign-in (LinkedIn sign-in optional), limited to the emails in `ALLOWED_EMAILS`
- **Postgres on Neon** + **Drizzle ORM**, with migrations in `drizzle/`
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
  lib/linkedin-import.ts   Browser-side parsing of the export ZIP / Shares.csv / pasted posts
  lib/claude.ts            Voice analysis with Claude (prompt, structured output, errors)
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
3. **GitHub OAuth app**: open https://github.com/settings/developers, choose **New OAuth App**, and set
   - Homepage URL: `http://localhost:3000`
   - Callback URL: `http://localhost:3000/api/auth/callback/github`
4. **Env vars**
   ```bash
   cp .env.example .env.local
   npx auth secret        # writes AUTH_SECRET into .env.local
   ```
   Fill in `DATABASE_URL`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `ALLOWED_EMAILS` (the email on your GitHub account), and `ANTHROPIC_API_KEY`.
5. **Create tables, then run**
   ```bash
   npm run db:migrate
   npm run dev
   ```

## Deploy to Vercel

1. Push this repo to GitHub, then in Vercel choose **Add New → Project** and import it.
2. **Storage → Create → Neon Postgres** and connect it to the project. This sets `DATABASE_URL` for you.
3. Add the env vars `AUTH_SECRET`, `ALLOWED_EMAILS`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and `ANTHROPIC_API_KEY`. Use a **second** GitHub OAuth app for production, with callback `https://<your-app>.vercel.app/api/auth/callback/github`.
4. Deploy. Production builds run `drizzle-kit migrate` before `next build`, so the schema stays current. Preview builds skip migrations unless `MIGRATE_ON_BUILD=1` is set, which is useful when previews get their own Neon branch.

## Importing your posts

1. On LinkedIn, go to **Me → Settings & Privacy → Data privacy → Get a copy of your data**, pick **Posts** (or the full archive) and request it. LinkedIn emails a download link, sometimes within minutes, sometimes up to a day later.
2. On a profile page, upload the `.zip` (or just `Shares.csv` from inside it). The file is read in your browser, and only post text, dates and links are saved. Reposts with no text of your own are skipped, and importing again never creates duplicates.
3. Or paste posts, with a line containing only `---` between them.
4. Exclude any posts that don't sound like you, then choose **Build voice profile**.

Voice analysis sends your profile details and up to 80 posts (pasted posts first, then the most recent) to Claude. One run costs roughly $0.05–0.20 depending on how many posts you have. You can edit the result; generation will use your edited version.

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
3. Generation: brain dump in, 2–3 drafts with hashtags streamed back; edits feed back into the voice profile
4. Media: image and video uploads (Vercel Blob), video frames and transcripts, alt text
5. Later: publish through LinkedIn's Share API, scheduling
