import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
} from "../shared/user-preferences";

export type UserRecord = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "owner" | "admin" | "member";
  created_at: string;
};

export type OrgRecord = {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member";
  active: boolean;
};

export type BotRecord = {
  id: string;
  org_id: string;
  owner_id: string;
  name: string;
  description: string;
  system_prompt: string;
  model: string;
  created_at: string;
};

export type ConversationRecord = {
  id: string;
  org_id: string;
  user_id: string;
  bot_id: string;
  bot_ids?: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type ConversationMessageRecord = {
  id: string;
  conversation_id: string;
  person_id: string | null;
  bot_id: string | null;
  role: "user" | "assistant" | "system";
  text: string;
  status: string;
  created_at: string;
};

export interface Store {
  readonly driver: "postgres" | "sqlite";
  ping(): Promise<boolean>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role?: "owner" | "admin" | "member";
  }): Promise<UserRecord>;
  createSession(input: {
    tokenHash: string;
    userId: string;
    expiresAt: string;
  }): Promise<void>;
  findSessionUser(tokenHash: string): Promise<UserRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  listOrganizations(userId: string): Promise<OrgRecord[]>;
  getPreferences(orgId: string, userId: string): Promise<UserPreferences>;
  savePreferences(
    orgId: string,
    userId: string,
    prefs: Partial<UserPreferences>,
  ): Promise<UserPreferences>;
  listBots(orgId: string): Promise<BotRecord[]>;
  getBot(orgId: string, botId: string): Promise<BotRecord | null>;
  createBot(input: {
    id: string;
    orgId: string;
    ownerId: string;
    name: string;
    description: string;
    systemPrompt: string;
    model?: string;
  }): Promise<BotRecord>;
  listConversations(
    orgId: string,
    userId: string,
  ): Promise<ConversationRecord[]>;
  createConversation(input: {
    id: string;
    orgId: string;
    userId: string;
    botId: string;
    botIds?: string[];
    title: string;
  }): Promise<ConversationRecord>;
  getConversation(
    orgId: string,
    userId: string,
    conversationId: string,
  ): Promise<ConversationRecord | null>;
  updateConversationTitle(
    orgId: string,
    userId: string,
    conversationId: string,
    title: string,
  ): Promise<ConversationRecord | null>;
  listMessages(conversationId: string): Promise<ConversationMessageRecord[]>;
  saveMessage(input: {
    id: string;
    conversationId: string;
    personId: string | null;
    botId: string | null;
    role: "user" | "assistant" | "system";
    text: string;
    status?: string;
  }): Promise<ConversationMessageRecord>;
}

const DEFAULT_BOT_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

function createSqliteStore(): Store {
  const dbPath = resolve(
    process.env.PHANTASY_DB_PATH ??
      resolve(import.meta.dir, "..", ".data", "phantasy-openbot.sqlite"),
  );
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath, { create: true });

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS org_members (
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      PRIMARY KEY (org_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS preferences (
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (org_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS bots (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      bot_id TEXT NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      person_id TEXT,
      bot_id TEXT,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL
    );
  `);

  // Idempotent column migrations for existing local SQLite databases
  const ensureColumn = (table: string, column: string, def: string) => {
    const cols = db.query(`PRAGMA table_info(${table})`).all() as Array<{
      name: string;
    }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
    }
  };
  ensureColumn("bots", "owner_id", "TEXT NOT NULL DEFAULT 'system'");
  ensureColumn("conversations", "user_id", "TEXT NOT NULL DEFAULT 'local-user'");
  ensureColumn("conversations", "bot_ids", "TEXT");
  ensureColumn("preferences", "org_id", "TEXT NOT NULL DEFAULT 'default'");
  ensureColumn("preferences", "user_id", "TEXT NOT NULL DEFAULT 'local-user'");

  const now = new Date().toISOString();
  db.query(
    "INSERT OR IGNORE INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)",
  ).run("default", "Phantasy", "default", now);
  db.query(
    "INSERT OR IGNORE INTO bots (id, org_id, owner_id, name, description, system_prompt, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    "default",
    "default",
    "system",
    "Rally",
    "Your Phantasy AI companion with live VTuber presence.",
    "You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.",
    DEFAULT_BOT_MODEL,
    now,
  );

  const store: Store = {
    driver: "sqlite",
    async ping() {
      db.query("SELECT 1").get();
      return true;
    },
    async findUserByEmail(email) {
      return (
        (db
          .query("SELECT * FROM users WHERE lower(email) = lower(?)")
          .get(email) as UserRecord | null) ?? null
      );
    },
    async findUserById(id) {
      return (
        (db
          .query("SELECT * FROM users WHERE id = ?")
          .get(id) as UserRecord | null) ?? null
      );
    },
    async createUser(input) {
      const createdAt = new Date().toISOString();
      const role = input.role ?? "member";
      db.query(
        "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(
        input.id,
        input.email.toLowerCase(),
        input.name,
        input.passwordHash,
        role,
        createdAt,
      );
      db.query(
        "INSERT OR IGNORE INTO org_members (org_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
      ).run("default", input.id, role, createdAt);
      return {
        id: input.id,
        email: input.email.toLowerCase(),
        name: input.name,
        password_hash: input.passwordHash,
        role,
        created_at: createdAt,
      };
    },
    async createSession(input) {
      db.query(
        "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
      ).run(
        input.tokenHash,
        input.userId,
        input.expiresAt,
        new Date().toISOString(),
      );
    },
    async findSessionUser(tokenHash) {
      const nowIso = new Date().toISOString();
      return (
        (db
          .query(
            `SELECT u.* FROM sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ? AND s.expires_at > ?`,
          )
          .get(tokenHash, nowIso) as UserRecord | null) ?? null
      );
    },
    async deleteSession(tokenHash) {
      db.query("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    },
    async listOrganizations(userId) {
      const rows = db
        .query(
          `SELECT o.id, o.name, o.slug, m.role
           FROM org_members m
           JOIN organizations o ON o.id = m.org_id
           WHERE m.user_id = ?`,
        )
        .all(userId) as Array<{
        id: string;
        name: string;
        slug: string;
        role: "owner" | "admin" | "member";
      }>;
      if (rows.length === 0) {
        return [
          {
            id: "default",
            name: "Phantasy",
            slug: "default",
            role: "member",
            active: true,
          },
        ];
      }
      return rows.map((r, i) => ({ ...r, active: i === 0 }));
    },
    async getPreferences(orgId, userId) {
      const row = db
        .query(
          "SELECT json FROM preferences WHERE org_id = ? AND user_id = ?",
        )
        .get(orgId, userId) as { json: string } | null;
      if (!row) {
        const initial: UserPreferences = {
          ...DEFAULT_USER_PREFERENCES,
          skin: "phantasy",
        };
        await store.savePreferences(orgId, userId, initial);
        return initial;
      }
      return { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(row.json) };
    },
    async savePreferences(orgId, userId, prefs) {
      const row = db
        .query(
          "SELECT json FROM preferences WHERE org_id = ? AND user_id = ?",
        )
        .get(orgId, userId) as { json: string } | null;
      const base: UserPreferences = row
        ? { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(row.json) }
        : { ...DEFAULT_USER_PREFERENCES, skin: "phantasy" };
      const merged: UserPreferences = { ...base, ...prefs };
      db.query(
        `INSERT INTO preferences (org_id, user_id, json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(org_id, user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
      ).run(orgId, userId, JSON.stringify(merged), new Date().toISOString());
      return merged;
    },
    async listBots(orgId) {
      return db
        .query("SELECT * FROM bots WHERE org_id = ? ORDER BY created_at ASC")
        .all(orgId) as BotRecord[];
    },
    async getBot(orgId, botId) {
      return (
        (db
          .query("SELECT * FROM bots WHERE org_id = ? AND id = ? LIMIT 1")
          .get(orgId, botId) as BotRecord | null) ?? null
      );
    },
    async createBot(input) {
      const nowIso = new Date().toISOString();
      const model = input.model ?? DEFAULT_BOT_MODEL;
      db.query(
        "INSERT INTO bots (id, org_id, owner_id, name, description, system_prompt, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(
        input.id,
        input.orgId,
        input.ownerId,
        input.name,
        input.description,
        input.systemPrompt,
        model,
        nowIso,
      );
      return {
        id: input.id,
        org_id: input.orgId,
        owner_id: input.ownerId,
        name: input.name,
        description: input.description,
        system_prompt: input.systemPrompt,
        model,
        created_at: nowIso,
      };
    },
    async listConversations(orgId, userId) {
      return db
        .query(
          "SELECT * FROM conversations WHERE org_id = ? AND user_id = ? ORDER BY updated_at DESC",
        )
        .all(orgId, userId) as ConversationRecord[];
    },
    async createConversation(input) {
      const nowIso = new Date().toISOString();
      const botIdsJson = JSON.stringify(
        input.botIds?.length ? input.botIds : [input.botId],
      );
      db.query(
        "INSERT INTO conversations (id, org_id, user_id, bot_id, bot_ids, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(
        input.id,
        input.orgId,
        input.userId,
        input.botId,
        botIdsJson,
        input.title,
        nowIso,
        nowIso,
      );
      return {
        id: input.id,
        org_id: input.orgId,
        user_id: input.userId,
        bot_id: input.botId,
        bot_ids: botIdsJson,
        title: input.title,
        created_at: nowIso,
        updated_at: nowIso,
      };
    },
    async getConversation(orgId, userId, conversationId) {
      return (
        (db
          .query(
            "SELECT * FROM conversations WHERE id = ? AND org_id = ? AND user_id = ?",
          )
          .get(conversationId, orgId, userId) as ConversationRecord | null) ??
        null
      );
    },
    async updateConversationTitle(orgId, userId, conversationId, title) {
      const nowIso = new Date().toISOString();
      db.query(
        "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND org_id = ? AND user_id = ?",
      ).run(title, nowIso, conversationId, orgId, userId);
      return (
        (db
          .query(
            "SELECT * FROM conversations WHERE id = ? AND org_id = ? AND user_id = ?",
          )
          .get(conversationId, orgId, userId) as ConversationRecord | null) ??
        null
      );
    },
    async listMessages(conversationId) {
      return db
        .query(
          "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC",
        )
        .all(conversationId) as ConversationMessageRecord[];
    },
    async saveMessage(input) {
      const nowIso = new Date().toISOString();
      const status = input.status ?? "completed";
      db.query(
        `INSERT INTO messages (id, conversation_id, person_id, bot_id, role, text, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET text = excluded.text, status = excluded.status`,
      ).run(
        input.id,
        input.conversationId,
        input.personId,
        input.botId,
        input.role,
        input.text,
        status,
        nowIso,
      );
      db.query("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
        nowIso,
        input.conversationId,
      );
      return {
        id: input.id,
        conversation_id: input.conversationId,
        person_id: input.personId,
        bot_id: input.botId,
        role: input.role,
        text: input.text,
        status,
        created_at: nowIso,
      };
    },
  };

  return store;
}

async function createPostgresStore(databaseUrl: string): Promise<Store> {
  const sql = new Bun.SQL(databaseUrl);

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS org_members (
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      PRIMARY KEY (org_id, user_id)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS preferences (
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (org_id, user_id)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS bots (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      bot_id TEXT NOT NULL,
      bot_ids TEXT,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  await sql`
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS bot_ids TEXT
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      person_id TEXT,
      bot_id TEXT,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL
    )
  `;

  const now = new Date().toISOString();
  await sql`
    INSERT INTO organizations (id, name, slug, created_at)
    VALUES ('default', 'Phantasy', 'default', ${now})
    ON CONFLICT (id) DO NOTHING
  `;
  await sql`
    INSERT INTO bots (id, org_id, owner_id, name, description, system_prompt, model, created_at)
    VALUES (
      'default',
      'default',
      'system',
      'Rally',
      'Your Phantasy AI companion with live VTuber presence.',
      'You are Rally, a helpful, concise, and expressive AI companion running in Phantasy.',
      ${DEFAULT_BOT_MODEL},
      ${now}
    )
    ON CONFLICT (id) DO NOTHING
  `;

  const store: Store = {
    driver: "postgres",
    async ping() {
      await sql`SELECT 1`;
      return true;
    },
    async findUserByEmail(email) {
      const rows =
        await sql`SELECT * FROM users WHERE lower(email) = lower(${email}) LIMIT 1`;
      return (rows[0] as UserRecord | undefined) ?? null;
    },
    async findUserById(id) {
      const rows = await sql`SELECT * FROM users WHERE id = ${id} LIMIT 1`;
      return (rows[0] as UserRecord | undefined) ?? null;
    },
    async createUser(input) {
      const createdAt = new Date().toISOString();
      const role = input.role ?? "member";
      const email = input.email.toLowerCase();
      await sql`
        INSERT INTO users (id, email, name, password_hash, role, created_at)
        VALUES (${input.id}, ${email}, ${input.name}, ${input.passwordHash}, ${role}, ${createdAt})
      `;
      await sql`
        INSERT INTO org_members (org_id, user_id, role, created_at)
        VALUES ('default', ${input.id}, ${role}, ${createdAt})
        ON CONFLICT (org_id, user_id) DO NOTHING
      `;
      return {
        id: input.id,
        email,
        name: input.name,
        password_hash: input.passwordHash,
        role,
        created_at: createdAt,
      };
    },
    async createSession(input) {
      await sql`
        INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
        VALUES (${input.tokenHash}, ${input.userId}, ${input.expiresAt}, ${new Date().toISOString()})
      `;
    },
    async findSessionUser(tokenHash) {
      const nowIso = new Date().toISOString();
      const rows = await sql`
        SELECT u.* FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ${tokenHash} AND s.expires_at > ${nowIso}
        LIMIT 1
      `;
      return (rows[0] as UserRecord | undefined) ?? null;
    },
    async deleteSession(tokenHash) {
      await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
    },
    async listOrganizations(userId) {
      const rows = (await sql`
        SELECT o.id, o.name, o.slug, m.role
        FROM org_members m
        JOIN organizations o ON o.id = m.org_id
        WHERE m.user_id = ${userId}
      `) as Array<{
        id: string;
        name: string;
        slug: string;
        role: "owner" | "admin" | "member";
      }>;
      if (rows.length === 0) {
        return [
          {
            id: "default",
            name: "Phantasy",
            slug: "default",
            role: "member",
            active: true,
          },
        ];
      }
      return rows.map((r, i) => ({ ...r, active: i === 0 }));
    },
    async getPreferences(orgId, userId) {
      const rows = await sql`
        SELECT json FROM preferences
        WHERE org_id = ${orgId} AND user_id = ${userId}
        LIMIT 1
      `;
      const row = rows[0] as { json: string } | undefined;
      if (!row) {
        const initial: UserPreferences = {
          ...DEFAULT_USER_PREFERENCES,
          skin: "phantasy",
        };
        await store.savePreferences(orgId, userId, initial);
        return initial;
      }
      return { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(row.json) };
    },
    async savePreferences(orgId, userId, prefs) {
      const rows = await sql`
        SELECT json FROM preferences
        WHERE org_id = ${orgId} AND user_id = ${userId}
        LIMIT 1
      `;
      const row = rows[0] as { json: string } | undefined;
      const base: UserPreferences = row
        ? { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(row.json) }
        : { ...DEFAULT_USER_PREFERENCES, skin: "phantasy" };
      const merged: UserPreferences = { ...base, ...prefs };
      await sql`
        INSERT INTO preferences (org_id, user_id, json, updated_at)
        VALUES (${orgId}, ${userId}, ${JSON.stringify(merged)}, ${new Date().toISOString()})
        ON CONFLICT (org_id, user_id)
        DO UPDATE SET json = EXCLUDED.json, updated_at = EXCLUDED.updated_at
      `;
      return merged;
    },
    async listBots(orgId) {
      return (await sql`
        SELECT * FROM bots WHERE org_id = ${orgId} ORDER BY created_at ASC
      `) as BotRecord[];
    },
    async getBot(orgId, botId) {
      const rows = await sql`
        SELECT * FROM bots WHERE org_id = ${orgId} AND id = ${botId} LIMIT 1
      `;
      return (rows[0] as BotRecord | undefined) ?? null;
    },
    async createBot(input) {
      const nowIso = new Date().toISOString();
      const model = input.model ?? DEFAULT_BOT_MODEL;
      await sql`
        INSERT INTO bots (id, org_id, owner_id, name, description, system_prompt, model, created_at)
        VALUES (${input.id}, ${input.orgId}, ${input.ownerId}, ${input.name}, ${input.description}, ${input.systemPrompt}, ${model}, ${nowIso})
      `;
      return {
        id: input.id,
        org_id: input.orgId,
        owner_id: input.ownerId,
        name: input.name,
        description: input.description,
        system_prompt: input.systemPrompt,
        model,
        created_at: nowIso,
      };
    },
    async listConversations(orgId, userId) {
      return (await sql`
        SELECT * FROM conversations
        WHERE org_id = ${orgId} AND user_id = ${userId}
        ORDER BY updated_at DESC
      `) as ConversationRecord[];
    },
    async createConversation(input) {
      const nowIso = new Date().toISOString();
      const botIdsJson = JSON.stringify(
        input.botIds?.length ? input.botIds : [input.botId],
      );
      await sql`
        INSERT INTO conversations (id, org_id, user_id, bot_id, bot_ids, title, created_at, updated_at)
        VALUES (${input.id}, ${input.orgId}, ${input.userId}, ${input.botId}, ${botIdsJson}, ${input.title}, ${nowIso}, ${nowIso})
      `;
      return {
        id: input.id,
        org_id: input.orgId,
        user_id: input.userId,
        bot_id: input.botId,
        bot_ids: botIdsJson,
        title: input.title,
        created_at: nowIso,
        updated_at: nowIso,
      };
    },
    async getConversation(orgId, userId, conversationId) {
      const rows = await sql`
        SELECT * FROM conversations
        WHERE id = ${conversationId} AND org_id = ${orgId} AND user_id = ${userId}
        LIMIT 1
      `;
      return (rows[0] as ConversationRecord | undefined) ?? null;
    },
    async updateConversationTitle(orgId, userId, conversationId, title) {
      const nowIso = new Date().toISOString();
      await sql`
        UPDATE conversations SET title = ${title}, updated_at = ${nowIso}
        WHERE id = ${conversationId} AND org_id = ${orgId} AND user_id = ${userId}
      `;
      const rows = await sql`
        SELECT * FROM conversations
        WHERE id = ${conversationId} AND org_id = ${orgId} AND user_id = ${userId}
        LIMIT 1
      `;
      return (rows[0] as ConversationRecord | undefined) ?? null;
    },
    async listMessages(conversationId) {
      return (await sql`
        SELECT * FROM messages
        WHERE conversation_id = ${conversationId}
        ORDER BY created_at DESC
      `) as ConversationMessageRecord[];
    },
    async saveMessage(input) {
      const nowIso = new Date().toISOString();
      const status = input.status ?? "completed";
      await sql`
        INSERT INTO messages (id, conversation_id, person_id, bot_id, role, text, status, created_at)
        VALUES (${input.id}, ${input.conversationId}, ${input.personId}, ${input.botId}, ${input.role}, ${input.text}, ${status}, ${nowIso})
        ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text, status = EXCLUDED.status
      `;
      await sql`
        UPDATE conversations SET updated_at = ${nowIso} WHERE id = ${input.conversationId}
      `;
      return {
        id: input.id,
        conversation_id: input.conversationId,
        person_id: input.personId,
        bot_id: input.botId,
        role: input.role,
        text: input.text,
        status,
        created_at: nowIso,
      };
    },
  };

  return store;
}

const dbUrl = process.env.DATABASE_URL?.trim();
const forceSqlite = process.env.PHANTASY_DB_DRIVER === "sqlite";

async function initStore(): Promise<Store> {
  if (
    !forceSqlite &&
    dbUrl &&
    (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))
  ) {
    try {
      return await createPostgresStore(dbUrl);
    } catch (error) {
      if (process.env.NODE_ENV === "production") {
        throw error;
      }
      console.warn(
        "[phantasy-server] Postgres connection failed in dev, falling back to SQLite:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  return createSqliteStore();
}

export const store: Store = await initStore();
