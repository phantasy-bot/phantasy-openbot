import {
  checkRateLimit,
  clearSessionCookie,
  clientIp,
  extractSessionToken,
  hashSessionToken,
  isMultiUserMode,
  issueSessionCookie,
  issueSessionToken,
  resolveRequestUser,
  verifyCloudHandoffToken,
} from "./auth";
import { handleCopilotRequest } from "./copilot";
import { store } from "./db";

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");

const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS ?? "http://localhost:3010,http://127.0.0.1:3010")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
);

function securityHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type, Authorization, X-Organization-Id";
    headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
  }
  return headers;
}

function json(
  req: Request,
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...securityHeaders(req), ...extraHeaders },
  });
}

function formatBot(row: {
  id: string;
  name: string;
  description: string;
}) {
  return {
    id: row.id,
    name: row.name,
    title: "Phantasy Companion",
    roleDescription: row.description,
    avatarSeed: row.id,
    visibility: "organization",
    hidden: false,
    pinned: true,
    systemOwned: true,
    packageBotId: row.id,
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

function formatConversation(row: {
  id: string;
  bot_id: string;
  title: string;
  created_at: string;
}) {
  return {
    id: row.id,
    name: row.title,
    botIds: [row.bot_id],
    threadId: row.id,
    active: true,
    lastMessageAt: null,
    summary: null,
    opening: null,
    lastMessage: null,
    lastMessageBotId: null,
    createdAt: row.created_at,
    pinned: false,
    lastReadAt: null,
    canRename: true,
    task: false,
    work: [],
  };
}

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const { pathname } = url;
    const method = req.method.toUpperCase();
    const ip = clientIp(req);

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: securityHeaders(req) });
    }

    // Health & readiness probes
    if (pathname === "/health" || pathname === "/api/health") {
      return json(req, {
        ok: true,
        service: "phantasy-openbot-oss",
        driver: store.driver,
        multiUser: isMultiUserMode(),
      });
    }
    if (pathname === "/ready" || pathname === "/api/ready") {
      try {
        await store.ping();
        return json(req, { ok: true, driver: store.driver });
      } catch {
        return json(req, { ok: false, error: "Database unavailable" }, 503);
      }
    }

    // Deployment capabilities (public pre-auth metadata)
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/deployment$/.test(pathname)
    ) {
      return json(req, {
        edition: isMultiUserMode() ? "team" : "personal",
        localEvaluation: false,
        generativeUi: true,
        selfHostBanner: false,
        transcription: true,
        voice: true,
        durableHistory: true,
        authProviders: [],
        hostedSignIn: Boolean(process.env.PHANTASY_CLOUD_URL),
        ssoConfigured: false,
        ssoRequired: false,
        builtInBots: true,
        isolatedBots: false,
        botComputers: false,
        api: ["v2"],
        launcherApi: 1,
        extensionApi: 1,
      });
    }

    // RFC 8414 OAuth Authorization Server Metadata (used by Phantasy Desktop connect_to_openbot)
    if (
      method === "GET" &&
      pathname === "/.well-known/oauth-authorization-server/api/auth"
    ) {
      const forwardedHost = req.headers.get("x-forwarded-host");
      const host = forwardedHost || req.headers.get("host") || url.host;
      const proto =
        req.headers.get("x-forwarded-proto") ||
        url.protocol.replace(":", "") ||
        "http";
      const base = `${proto}://${host}`;
      return json(req, {
        issuer: base,
        authorization_endpoint: `${base}/api/auth/oauth2/authorize`,
        token_endpoint: `${base}/api/auth/oauth2/token`,
        scopes_supported: ["openbot", "offline_access"],
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
      });
    }

    // OAuth2 authorize & token endpoints for desktop app sign-in
    if (method === "GET" && pathname === "/api/auth/oauth2/authorize") {
      const redirectUri = url.searchParams.get("redirect_uri") ?? "";
      const state = url.searchParams.get("state") ?? "";
      if (!redirectUri) {
        return json(req, { error: "redirect_uri is required" }, 400);
      }
      const user = await resolveRequestUser(req);
      if (!user) {
        const signUrl = new URL("/api/auth/hosted/sign-in", url.origin);
        signUrl.searchParams.set("next", url.pathname + url.search);
        return new Response(null, {
          status: 302,
          headers: { ...securityHeaders(req), Location: signUrl.toString() },
        });
      }
      const code = Buffer.from(
        JSON.stringify({ uid: user.id, exp: Date.now() + 120_000 }),
      ).toString("base64url");
      const target = new URL(redirectUri);
      target.searchParams.set("code", code);
      if (state) target.searchParams.set("state", state);
      return new Response(null, {
        status: 302,
        headers: { ...securityHeaders(req), Location: target.toString() },
      });
    }

    if (method === "POST" && pathname === "/api/auth/oauth2/token") {
      const raw = await req.text();
      const params = new URLSearchParams(raw);
      const code = params.get("code") ?? "";
      let userId = "local-user";
      if (code) {
        try {
          const decoded = JSON.parse(
            Buffer.from(code, "base64url").toString("utf8"),
          ) as { uid?: string };
          if (decoded.uid) userId = decoded.uid;
        } catch {
          // Keep fallback in local mode
        }
      }
      const accessToken = await issueSessionToken(userId);
      const refreshToken = await issueSessionToken(userId);
      return json(req, {
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: "Bearer",
        expires_in: 3600,
        scope: "openbot offline_access",
      });
    }

    // Auth endpoints (rate limited)
    if (pathname.startsWith("/api/auth/")) {
      if (!checkRateLimit(`auth:${ip}`, 20, 60_000)) {
        return json(req, { error: "Too many auth requests" }, 429);
      }

      if (method === "GET" && pathname === "/api/auth/hosted/sign-in") {
        const cloudUrl = (
          process.env.PHANTASY_CLOUD_URL ?? "https://my.phantasy.bot"
        ).replace(/\/+$/, "");
        const callbackUrl = new URL("/api/auth/cloud-handoff", url.origin);
        const nextPath = url.searchParams.get("next") ?? "/";
        const target = new URL("/api/auth/openbot-handoff", cloudUrl);
        target.searchParams.set("redirect_uri", callbackUrl.toString());
        target.searchParams.set("next", nextPath);
        return new Response(null, {
          status: 302,
          headers: { ...securityHeaders(req), Location: target.toString() },
        });
      }

      if (method === "GET" && pathname === "/api/auth/cloud-handoff") {
        const token = url.searchParams.get("token") ?? "";
        const nextPath = url.searchParams.get("next") ?? "/";
        const payload = verifyCloudHandoffToken(token);
        if (!payload) {
          return json(req, { error: "Invalid or expired handoff token" }, 401);
        }
        let user = await store.findUserByEmail(payload.email);
        if (!user) {
          user = await store.createUser({
            id: payload.sub,
            email: payload.email,
            name: payload.name || "Creator",
            passwordHash: "",
            role: "member",
          });
        }
        const cookie = await issueSessionCookie(user.id);
        const safeNext = nextPath.startsWith("/") ? nextPath : "/";
        return new Response(null, {
          status: 302,
          headers: {
            ...securityHeaders(req),
            "Set-Cookie": cookie,
            Location: safeNext,
          },
        });
      }

      if (method === "POST" && pathname === "/api/auth/sign-up") {
        const body = (await req.json().catch(() => ({}))) as {
          email?: string;
          password?: string;
          name?: string;
        };
        const email = body.email?.trim().toLowerCase() ?? "";
        const password = body.password ?? "";
        const name = body.name?.trim() || email.split("@")[0] || "Creator";
        if (!email.includes("@") || password.length < 8) {
          return json(
            req,
            { error: "Valid email and password (8+ chars) required." },
            400,
          );
        }
        const existing = await store.findUserByEmail(email);
        if (existing) {
          return json(req, { error: "Account already exists." }, 409);
        }
        const passwordHash = await Bun.password.hash(password);
        const user = await store.createUser({
          id: crypto.randomUUID(),
          email,
          name,
          passwordHash,
          role: "member",
        });
        const cookie = await issueSessionCookie(user.id);
        return json(
          req,
          { user: { id: user.id, email: user.email, name: user.name } },
          201,
          { "Set-Cookie": cookie },
        );
      }

      if (method === "POST" && pathname === "/api/auth/sign-in") {
        const body = (await req.json().catch(() => ({}))) as {
          email?: string;
          password?: string;
        };
        const email = body.email?.trim().toLowerCase() ?? "";
        const password = body.password ?? "";
        const user = await store.findUserByEmail(email);
        if (
          !user ||
          !(await Bun.password.verify(password, user.password_hash))
        ) {
          return json(req, { error: "Invalid email or password." }, 401);
        }
        const cookie = await issueSessionCookie(user.id);
        return json(
          req,
          { user: { id: user.id, email: user.email, name: user.name } },
          200,
          { "Set-Cookie": cookie },
        );
      }

      if (method === "POST" && pathname === "/api/auth/sign-out") {
        const token = extractSessionToken(req);
        if (token) {
          await store.deleteSession(hashSessionToken(token));
        }
        return json(req, { ok: true }, 200, {
          "Set-Cookie": clearSessionCookie(),
        });
      }

      if (method === "GET" && pathname === "/api/auth/session") {
        const user = await resolveRequestUser(req);
        if (!user) return json(req, { session: null }, 401);
        return json(req, {
          user: { id: user.id, email: user.email, name: user.name },
        });
      }
    }

    // All /api/copilotkit and /api/v2/* routes require an authenticated user
    const user = await resolveRequestUser(req);
    if (!user) {
      return json(
        req,
        { error: "Authentication required", code: "UNAUTHORIZED" },
        401,
      );
    }

    // CopilotKit runtime info check (used by Phantasy Desktop serves_the_app)
    if (method === "GET" && pathname === "/api/copilotkit/info") {
      return json(req, {
        version: "1.0.0",
        agents: {
          default: {
            name: "Rally",
            description: "Phantasy companion",
          },
        },
      });
    }

    // CopilotKit AG-UI runtime endpoint (rate limited per user)
    if (
      pathname === "/api/copilotkit" ||
      pathname.startsWith("/api/copilotkit/")
    ) {
      if (!checkRateLimit(`copilot:${user.id}`, 60, 60_000)) {
        return json(req, { error: "Rate limit exceeded" }, 429);
      }
      return handleCopilotRequest(req);
    }

    // Current user (both /api/v2/people/me and /api/v2/organizations/:orgId/people/me)
    if (
      pathname === "/api/v2/people/me" ||
      /^\/api\/v2\/organizations\/[^/]+\/people\/me$/.test(pathname)
    ) {
      return json(req, {
        person: {
          id: user.id,
          email: user.email,
          name: user.name,
          needsName: false,
          image: null,
          role: user.role,
          onboarding: {
            step: 0,
            completedAt: user.created_at,
          },
          providers: [],
        },
        openbotVersion: "1.0.0-oss",
      });
    }

    if (method === "GET" && pathname === "/api/v2/people/me/capabilities") {
      return json(req, {
        isolatedBots: false,
        canCreateOrganizations: false,
        canManageBilling: false,
      });
    }

    if (
      method === "GET" &&
      pathname === "/api/v2/people/me/account-deletion"
    ) {
      return json(req, { deleting: false, scheduledAt: null });
    }

    if (method === "GET" && pathname === "/api/v2/people/me/organizations") {
      const organizations = await store.listOrganizations(user.id);
      return json(req, { organizations, canCreate: false, nextCursor: null });
    }

    if (method === "GET" && pathname === "/api/v2/people/me/invitations") {
      return json(req, { invitations: [], nextCursor: null });
    }

    // Preferences (scoped by orgId + authenticated user.id)
    const prefMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/people\/[^/]+\/preferences$/,
    );
    if (prefMatch) {
      const orgId = decodeURIComponent(prefMatch[1] ?? "default");
      if (method === "GET") {
        return json(req, await store.getPreferences(orgId, user.id));
      }
      if (method === "PUT" || method === "PATCH") {
        const body = (await req.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        return json(req, await store.savePreferences(orgId, user.id, body));
      }
    }

    // AI connections
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/ai-connections?$/.test(pathname)
    ) {
      return json(req, {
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
    const botsMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/bots$/,
    );
    if (botsMatch && method === "GET") {
      const orgId = decodeURIComponent(botsMatch[1] ?? "default");
      const rows = await store.listBots(orgId);
      return json(req, {
        bots: rows.map(formatBot),
        nextCursor: null,
      });
    }

    // Conversations (per-user isolated)
    const convsMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/conversations$/,
    );
    if (convsMatch) {
      const orgId = decodeURIComponent(convsMatch[1] ?? "default");
      if (method === "GET") {
        const rows = await store.listConversations(orgId, user.id);
        return json(req, {
          conversations: rows.map(formatConversation),
          nextCursor: null,
        });
      }
      if (method === "POST") {
        const body = (await req.json().catch(() => ({}))) as {
          botId?: string;
          title?: string;
        };
        const created = await store.createConversation({
          id: crypto.randomUUID(),
          orgId,
          userId: user.id,
          botId: body.botId ?? "default",
          title: body.title ?? "Chat with Rally",
        });
        return json(req, { conversation: formatConversation(created) }, 201);
      }
    }

    const convMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/conversations\/([^/]+)$/,
    );
    if (convMatch && method === "GET") {
      const orgId = decodeURIComponent(convMatch[1] ?? "default");
      const convId = decodeURIComponent(convMatch[2] ?? "");
      const found = await store.getConversation(orgId, user.id, convId);
      if (!found) {
        return json(req, { error: "Conversation not found" }, 404);
      }
      return json(req, { conversation: formatConversation(found) });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/conversations\/[^/]+\/messages$/.test(
        pathname,
      )
    ) {
      return json(req, { messages: [], nextCursor: null });
    }

    // Organization & person OpenAPI v2 endpoints (exact Page & status schemas)
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/app-setup$/.test(pathname)
    ) {
      return json(req, {
        directoryAvailable: false,
        directoryProvider: null,
        redirectUri: null,
        authorizesPerAction: false,
        botsMayCallBack: false,
      });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/shortened-tool-names$/.test(pathname)
    ) {
      return json(req, { names: {} });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/people\/[^/]+\/learning-review$/.test(
        pathname,
      )
    ) {
      return json(req, { spaces: [] });
    }

    if (
      method === "GET" &&
      (/^\/api\/v2\/organizations\/[^/]+\/settings\/learning$/.test(pathname) ||
        /^\/api\/v2\/organizations\/[^/]+\/people\/[^/]+\/learning-settings$/.test(
          pathname,
        ))
    ) {
      return json(req, {
        enabled: false,
        autoApprove: false,
        spaces: [],
      });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/saved-logins\/unusable$/.test(pathname)
    ) {
      return json(req, { count: 0, origins: [] });
    }

    // Exact OpenAPI Page responses for all list endpoints (org-scoped and person-scoped)
    const LIST_RESPONSES: Record<string, Record<string, unknown>> = {
      apps: { apps: [], nextCursor: null },
      "giveable-apps": { apps: [], nextCursor: null },
      "app-access-requests": { appAccessRequests: [], nextCursor: null },
      "app-directory": { entries: [], total: 0, nextCursor: null },
      questions: { questions: [], nextCursor: null },
      approvals: { approvals: [], nextCursor: null },
      "approval-rules": { approvalRules: [], nextCursor: null },
      tasks: { tasks: [], nextCursor: null },
      "check-ins": { checkIns: [], allowed: false, nextCursor: null },
      "check-in-items": { checkInItems: [], nextCursor: null },
      "github-event-sources": { githubEventSources: [], nextCursor: null },
      "connected-accounts": { accounts: [], nextCursor: null },
      "notification-transports": {
        notificationTransports: [],
        nextCursor: null,
      },
      devices: { devices: [], nextCursor: null },
      deliveries: { deliveries: [], nextCursor: null },
      "saved-logins": {
        savedLogins: [],
        passwordManager: false,
        nextCursor: null,
      },
      "sign-in-requests": { signInRequests: [], nextCursor: null },
      credentials: { credentials: [], nextCursor: null },
      "api-keys": { apiKeys: [], nextCursor: null },
      sessions: { sessions: [], nextCursor: null },
      "linked-accounts": { linkedAccounts: [], nextCursor: null },
      "linked-account-providers": {
        linkedAccountProviders: [],
        nextCursor: null,
      },
      "identity-providers": {
        identityProviders: [],
        providers: [],
        required: false,
        nextCursor: null,
      },
      skills: { skills: [], containerId: null, nextCursor: null },
      "published-skills": { skills: [], containerId: null, nextCursor: null },
      "learned-skills": { skills: [], containerId: null, nextCursor: null },
      recordings: { recordings: [], unavailable: null, nextCursor: null },
      "skill-sharing-requests": { requests: [], nextCursor: null },
      connections: { connections: [], nextCursor: null },
      artifacts: { artifacts: [], nextCursor: null },
      routines: { routines: [], nextCursor: null },
      memories: { memories: [], nextCursor: null },
      "memory-sources": { sources: [], nextCursor: null },
      goals: { goals: [], nextCursor: null },
      teams: { teams: [], canCreate: false, nextCursor: null },
      members: { members: [], nextCursor: null },
      invitations: { invitations: [], nextCursor: null },
      computers: {
        computers: [],
        isolation: { enabled: false },
        nextCursor: null,
      },
      components: { components: [], nextCursor: null },
      "data-functions": { functions: [], nextCursor: null },
      attention: { attention: [], lastPingId: null, nextCursor: null },
      "audit-events": { auditEvents: [], nextCursor: null },
      "network-policies": { networkPolicies: [], nextCursor: null },
      "recorder-connections": {
        recorderConnections: [],
        extensionIds: [],
        nextCursor: null,
      },
      models: { models: [], items: [], nextCursor: null },
      plugins: { plugins: [], items: [], nextCursor: null },
    };

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/(?:people\/[^/]+\/)?([^/]+)$/.test(
        pathname,
      )
    ) {
      const segment = pathname.split("/").pop() ?? "";
      if (segment in LIST_RESPONSES) {
        return json(req, LIST_RESPONSES[segment]);
      }
    }

    if (method === "POST" && pathname === "/api/v2/app-errors") {
      return json(req, { ok: true }, 202);
    }

    if (method === "GET" && pathname.startsWith("/api/v2/")) {
      return json(req, {
        ok: true,
        providers: [],
        items: [],
        spaces: [],
        nextCursor: null,
      });
    }

    return json(req, { error: "Not found", path: pathname }, 404);
  },
});

console.log(
  `Phantasy OpenBot OSS server (${store.driver}, multiUser=${isMultiUserMode()}) listening on http://${server.hostname}:${server.port}`,
);
