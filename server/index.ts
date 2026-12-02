import { handleCopilotRequest } from "./copilot";
import {
  getPreferences,
  listBots,
  listChannels,
  savePreferences,
} from "./db";

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "127.0.0.1";

const DEFAULT_PERSON = {
  id: "local-user",
  email: "you@phantasy.local",
  name: "Creator",
  needsName: false,
  image: null,
  role: "owner",
  onboarding: {
    step: 0,
    completedAt: "2026-01-01T00:00:00.000Z",
  },
  providers: [],
};

const DEFAULT_DEPLOYMENT = {
  edition: "personal",
  localEvaluation: true,
  generativeUi: true,
  selfHostBanner: false,
  transcription: true,
  voice: true,
  durableHistory: true,
  authProviders: [],
  hostedSignIn: false,
  ssoConfigured: false,
  ssoRequired: false,
  builtInBots: true,
  isolatedBots: false,
  botComputers: false,
  api: ["v2"],
  launcherApi: 1,
  extensionApi: 1,
};

function formatBot(row: Record<string, unknown>) {
  return {
    id: String(row.id ?? "default"),
    name: String(row.name ?? "Rally"),
    title: "Phantasy Companion",
    roleDescription: String(
      row.description ?? "Your Phantasy AI companion with live VTuber presence.",
    ),
    avatarSeed: String(row.id ?? "rally"),
    visibility: "organization",
    hidden: false,
    pinned: true,
    systemOwned: true,
    packageBotId: String(row.id ?? "default"),
    endpoint: null,
    hasAuth: false,
    hasCallbackToken: false,
    isolated: false,
    builtIn: true,
    runsOnOpenBotModel: true,
    keyFromOpenBot: false,
    framework: "Phantasy",
    canManage: true,
    mine: true,
    assignedToMe: true,
  };
}

function formatConversation(row: Record<string, unknown>) {
  const id = String(row.id ?? "general");
  return {
    id,
    name: String(row.title ?? "Chat with Rally"),
    botIds: [String(row.bot_id ?? "default")],
    threadId: id,
    active: true,
    lastMessageAt: null,
    summary: null,
    opening: null,
    lastMessage: null,
    lastMessageBotId: null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    pinned: false,
    lastReadAt: null,
    canRename: true,
    task: false,
    work: [],
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const { pathname } = url;
    const method = req.method.toUpperCase();

    if (pathname === "/health" || pathname === "/api/health") {
      return json({ ok: true, service: "phantasy-openbot-oss", port: PORT });
    }

    // CopilotKit AG-UI runtime endpoint
    if (
      pathname === "/api/copilotkit" ||
      pathname.startsWith("/api/copilotkit/")
    ) {
      return handleCopilotRequest(req);
    }

    // Deployment capabilities
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/deployment$/.test(pathname)
    ) {
      return json(DEFAULT_DEPLOYMENT);
    }

    // Current user
    if (pathname === "/api/v2/people/me") {
      if (method === "GET") {
        return json({
          person: DEFAULT_PERSON,
          openbotVersion: "1.0.0-oss",
        });
      }
      if (method === "PATCH" || method === "PUT") {
        const body = (await req.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        return json({
          person: { ...DEFAULT_PERSON, ...body },
          openbotVersion: "1.0.0-oss",
        });
      }
    }

    // Capabilities
    if (method === "GET" && pathname === "/api/v2/people/me/capabilities") {
      return json({
        isolatedBots: false,
        canCreateOrganizations: false,
        canManageBilling: false,
      });
    }

    if (
      method === "GET" &&
      pathname === "/api/v2/people/me/account-deletion"
    ) {
      return json({ deleting: false, scheduledAt: null });
    }

    // Organizations
    if (method === "GET" && pathname === "/api/v2/people/me/organizations") {
      return json({
        organizations: [
          {
            id: "default",
            name: "Phantasy",
            slug: "default",
            role: "owner",
            active: true,
          },
        ],
        canCreate: false,
        nextCursor: null,
      });
    }

    if (method === "GET" && pathname === "/api/v2/people/me/invitations") {
      return json({ invitations: [], nextCursor: null });
    }

    // Preferences (persisted in SQLite, defaults to skin: "phantasy")
    const prefMatch = pathname.match(
      /^\/api\/v2\/organizations\/[^/]+\/people\/([^/]+)\/preferences$/,
    );
    if (prefMatch) {
      const personId = decodeURIComponent(prefMatch[1] ?? "local-user");
      if (method === "GET") {
        return json(getPreferences(personId));
      }
      if (method === "PUT" || method === "PATCH") {
        const body = (await req.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        return json(savePreferences(body, personId));
      }
    }

    // AI connections
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/ai-connections?$/.test(pathname)
    ) {
      return json({
        connections: [
          {
            id: "default",
            provider: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
            label: process.env.OPENAI_BASE_URL
              ? "Phantasy Gateway"
              : "OpenAI Compatible",
            status: "connected",
          },
        ],
        nextCursor: null,
        signIns: [],
      });
    }

    // Bots
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/bots$/.test(pathname)
    ) {
      const rows = listBots("default") as Record<string, unknown>[];
      return json({
        bots: rows.map(formatBot),
        nextCursor: null,
      });
    }

    // Conversations
    if (/^\/api\/v2\/organizations\/[^/]+\/conversations$/.test(pathname)) {
      if (method === "GET") {
        const rows = listChannels("default") as Record<string, unknown>[];
        return json({
          conversations: rows.map(formatConversation),
          nextCursor: null,
        });
      }
      if (method === "POST") {
        const id = crypto.randomUUID();
        return json({
          conversation: formatConversation({
            id,
            bot_id: "default",
            title: "New Chat",
            created_at: new Date().toISOString(),
          }),
        });
      }
    }

    const convMatch = pathname.match(
      /^\/api\/v2\/organizations\/[^/]+\/conversations\/([^/]+)$/,
    );
    if (convMatch && method === "GET") {
      return json({
        conversation: formatConversation({
          id: convMatch[1],
          bot_id: "default",
          title: "Chat with Rally",
          created_at: new Date().toISOString(),
        }),
      });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/conversations\/[^/]+\/messages$/.test(
        pathname,
      )
    ) {
      return json({ messages: [], nextCursor: null });
    }

    // Generic list endpoints
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/(connections|approvals|artifacts|routines|skills|memories|plugins|teams|members|invitations|models|attention)$/.test(
        pathname,
      )
    ) {
      const key = pathname.split("/").pop() ?? "items";
      return json({ [key]: [], items: [], nextCursor: null });
    }

    if (method === "POST" && pathname === "/api/v2/app-errors") {
      return json({ ok: true }, 202);
    }

    if (method === "GET" && pathname.startsWith("/api/v2/")) {
      return json({ ok: true, items: [], nextCursor: null });
    }

    return json({ error: "Not found", path: pathname }, 404);
  },
});

console.log(
  `Phantasy OpenBot OSS server listening on http://${server.hostname}:${server.port}`,
);
