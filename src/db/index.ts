import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;

let _db: Db | undefined;

function isLocal(url: string) {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "";
  } catch {
    return false;
  }
}

/**
 * Lazily create the client so `next build` works without DATABASE_URL
 * (e.g. in CI); it's only required once a request actually touches the DB.
 * Neon (production) uses the HTTP driver; a localhost URL uses node-postgres,
 * so you can develop against a plain local Postgres.
 */
export function getDb(): Db {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _db = isLocal(url)
      ? // Same query API; cast so callers see a single Db type.
        (drizzlePg(new Pool({ connectionString: url }), { schema }) as unknown as Db)
      : drizzleNeon(neon(url), { schema });
  }
  return _db;
}
