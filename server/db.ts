import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
} from "../shared/user-preferences";

const dbPath = resolve(
  process.env.PHANTASY_DB_PATH ??
    resolve(import.meta.dir, "..", ".data", "phantasy-openbot.sqlite"),
);
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath, { create: true });

db.exec(`
  CREATE TABLE IF NOT EXISTS preferences (
    person_id TEXT PRIMARY KEY,
    json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bots (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    system_prompt TEXT NOT NULL,
    model TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    bot_id TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const now = new Date().toISOString();

// Seed default companion bot if none exists
const existingBot = db.query("SELECT id FROM bots LIMIT 1").get();
if (!existingBot) {
  db.query(
    "INSERT INTO bots (id, org_id, name, description, system_prompt, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    "default",
    "default",
    "Rally",
    "Your Phantasy AI companion with live VTuber presence.",
    "You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.",
    process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    now,
  );
}

// Seed default channel if none exists
const existingChannel = db.query("SELECT id FROM channels LIMIT 1").get();
if (!existingChannel) {
  db.query(
    "INSERT INTO channels (id, org_id, bot_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run("general", "default", "default", "Chat with Rally", now, now);
}

export function getPreferences(personId = "local-user"): UserPreferences {
  const row = db
    .query("SELECT json FROM preferences WHERE person_id = ?")
    .get(personId) as { json: string } | null;

  if (!row) {
    const initial: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      skin: "phantasy",
    };
    savePreferences(initial, personId);
    return initial;
  }

  try {
    return {
      ...DEFAULT_USER_PREFERENCES,
      ...JSON.parse(row.json),
    };
  } catch {
    return { ...DEFAULT_USER_PREFERENCES, skin: "phantasy" };
  }
}

export function savePreferences(
  prefs: Partial<UserPreferences>,
  personId = "local-user",
): UserPreferences {
  const current = db
    .query("SELECT json FROM preferences WHERE person_id = ?")
    .get(personId) as { json: string } | null;

  const base: UserPreferences = current
    ? { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(current.json) }
    : { ...DEFAULT_USER_PREFERENCES, skin: "phantasy" };

  const merged: UserPreferences = { ...base, ...prefs };
  db.query(
    "INSERT INTO preferences (person_id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(person_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at",
  ).run(personId, JSON.stringify(merged), new Date().toISOString());

  return merged;
}

export function listBots(orgId = "default") {
  return db
    .query("SELECT * FROM bots WHERE org_id = ? ORDER BY created_at ASC")
    .all(orgId);
}

export function listChannels(orgId = "default") {
  return db
    .query("SELECT * FROM channels WHERE org_id = ? ORDER BY updated_at DESC")
    .all(orgId);
}
