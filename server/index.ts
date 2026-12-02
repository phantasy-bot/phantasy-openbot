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

    // Account deletion status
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
      });
    }

    if (method === "GET" && pathname === "/api/v2/people/me/invitations") {
      return json({ invitations: [] });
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

    // AI connection check
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/ai-connection$/.test(pathname)
    ) {
      return json({
        connected: true,
        provider: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
      });
    }

    // Bots
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/bots$/.test(pathname)
    ) {
      return json({ bots: listBots("default") });
    }

    // Channels / conversations
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/channels$/.test(pathname)
    ) {
      return json({ channels: listChannels("default") });
    }

    // Generic list endpoints so all OpenBot tabs load cleanly
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/(connections|approvals|artifacts|routines|skills|memories|plugins|teams|members|invitations)$/.test(
        pathname,
      )
    ) {
      const key = pathname.split("/").pop() ?? "items";
      return json({ [key]: [], items: [] });
    }

    // App error telemetry sink
    if (method === "POST" && pathname === "/api/v2/app-errors") {
      return json({ ok: true }, 202);
    }

    // Fallback for any other GET /api/v2/* route
    if (method === "GET" && pathname.startsWith("/api/v2/")) {
      return json({ ok: true, items: [] });
    }

    return json({ error: "Not found", path: pathname }, 404);
  },
});

console.log(
  `Phantasy OpenBot OSS server listening on http://${server.hostname}:${server.port}`,
);
