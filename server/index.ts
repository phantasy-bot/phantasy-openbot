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

function parseBotIds(row: { bot_id: string; bot_ids?: string }): string[] {
  if (row.bot_ids) {
    try {
      const parsed = JSON.parse(row.bot_ids);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(String);
      }
    } catch {
      // fall through to single botId
    }
  }
  return [row.bot_id];
}

function formatConversation(row: {
  id: string;
  bot_id: string;
  bot_ids?: string;
  title: string;
  created_at: string;
}) {
  const botIds = parseBotIds(row);
  return {
    id: row.id,
    name: row.title,
    botIds,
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

async function generateCompanionReply(input: {
  botName: string;
  systemPrompt: string;
  model: string;
  history: Array<{ role: "user" | "assistant" | "system"; text: string }>;
  peerNames: string[];
}): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return `[${input.botName}] Ready when you configure OPENAI_API_KEY in .env.`;
  }
  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const peerLine =
    input.peerNames.length > 1
      ? ` You are in a group conversation alongside: ${input.peerNames.join(", ")}. Keep your reply concise and in-character.`
      : "";
  const messages = [
    { role: "system" as const, content: `${input.systemPrompt}${peerLine}` },
    ...input.history
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.text })),
  ];
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: input.model || process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    return `Could not reach model (${res.status}): ${errText.slice(0, 140)}`;
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return (
    data.choices?.[0]?.message?.content?.trim() ||
    "I heard you, though the model returned an empty reply."
  );
}

async function runGroupReplies(input: {
  orgId: string;
  conversationId: string;
  userId: string;
  targetBotIds: string[];
}): Promise<void> {
  const allBots = await store.listBots(input.orgId);
  const botById = new Map(allBots.map((b) => [b.id, b]));
  const peerNames = input.targetBotIds.map(
    (id) => botById.get(id)?.name ?? id,
  );

  for (const botId of input.targetBotIds) {
    const bot = botById.get(botId);
    const botName = bot?.name ?? "Companion";
    const msgId = crypto.randomUUID();
    await store.saveMessage({
      id: msgId,
      conversationId: input.conversationId,
      personId: input.userId,
      botId,
      role: "assistant",
      text: "",
      status: "running",
    });

    const historyRows = (await store.listMessages(input.conversationId))
      .filter((m) => m.text.length > 0)
      .reverse();
    const reply = await generateCompanionReply({
      botName,
      systemPrompt:
        bot?.system_prompt ?? `You are ${botName}, a helpful companion.`,
      model: bot?.model ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      history: historyRows.map((m) => ({
        role: m.role,
        text: m.bot_id && m.bot_id !== botId
          ? `[${botById.get(m.bot_id)?.name ?? m.bot_id}]: ${m.text}`
          : m.text,
      })),
      peerNames,
    }).catch((err: unknown) =>
      err instanceof Error ? `Error: ${err.message}` : "Failed to reply.",
    );

    await store.saveMessage({
      id: msgId,
      conversationId: input.conversationId,
      personId: input.userId,
      botId,
      role: "assistant",
      text: reply,
      status: "completed",
    });
  }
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

    if (
      method === "GET" &&
      (/^\/api\/v2\/people\/me\/capabilities$/.test(pathname) ||
        /^\/api\/v2\/organizations\/[^/]+\/people\/[^/]+\/capabilities$/.test(
          pathname,
        ))
    ) {
      return json(req, {
        capabilities: {
          isolatedComputers: false,
          builtInBots: true,
          generativeUi: true,
        },
        enforced: false,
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

    // Setup checklist (/settings/setup)
    if (
      /^\/api\/v2\/organizations\/[^/]+\/setup-checklist(?:\/check)?$/.test(
        pathname,
      )
    ) {
      return json(req, {
        audience: "admin",
        rows: [
          {
            id: "model",
            scope: "deployment",
            title: "AI model provider",
            required: true,
            status: "ready",
            ready: true,
            detail: process.env.OPENAI_BASE_URL
              ? "Connected to Phantasy Gateway."
              : "Connected to OpenAI-compatible provider.",
            fix: null,
          },
          {
            id: "chat",
            scope: "deployment",
            title: "Companion chat",
            required: false,
            status: "ready",
            ready: true,
            detail: "Ready for 1-on-1 and group chats.",
            fix: null,
          },
        ],
      });
    }

    // Model catalogue & single AI connection
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/model-catalogue$/.test(pathname)
    ) {
      const defaultModel = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
      return json(req, {
        provider: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
        source: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
        exposure: "all",
        default: defaultModel,
        models: [
          {
            id: defaultModel,
            label: defaultModel,
            vendor: "openai",
          },
        ],
        choosable: true,
        listed: true,
        connections: [],
        imageModels: [],
        imageModel: null,
      });
    }

    if (
      method === "GET" &&
      (/^\/api\/v2\/organizations\/[^/]+\/ai-connection$/.test(pathname) ||
        /^\/api\/v2\/organizations\/[^/]+\/people\/[^/]+\/ai-connection$/.test(
          pathname,
        ))
    ) {
      return json(req, {
        connected: true,
        source: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
        provider: process.env.OPENAI_BASE_URL ? "gateway" : "openai",
        hasKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
      });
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

    // Bots (GET + POST create companion)
    const botsMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/bots$/,
    );
    if (botsMatch) {
      const orgId = decodeURIComponent(botsMatch[1] ?? "default");
      if (method === "GET") {
        const rows = await store.listBots(orgId);
        return json(req, {
          bots: rows.map(formatBot),
          nextCursor: null,
        });
      }
      if (method === "POST") {
        const body = (await req.json().catch(() => ({}))) as {
          name?: string;
          roleDescription?: string;
          title?: string;
          instructions?: string;
          model?: string;
        };
        const name = body.name?.trim() || "New Companion";
        const created = await store.createBot({
          id: crypto.randomUUID(),
          orgId,
          ownerId: user.id,
          name,
          description:
            body.roleDescription?.trim() ||
            body.title?.trim() ||
            `${name} companion`,
          systemPrompt:
            body.instructions?.trim() ||
            `You are ${name}, a helpful and expressive companion.`,
          model: body.model,
        });
        return json(req, { bot: formatBot(created) }, 201);
      }
    }

    const botMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/bots\/([^/]+)$/,
    );
    if (botMatch && method === "GET") {
      const orgId = decodeURIComponent(botMatch[1] ?? "default");
      const botId = decodeURIComponent(botMatch[2] ?? "default");
      const bot = await store.getBot(orgId, botId);
      if (!bot) {
        return json(req, { error: "Bot not found" }, 404);
      }
      return json(req, { bot: formatBot(bot) });
    }

    // Conversations & Group Chats (per-user isolated)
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
          botIds?: string[];
          title?: string;
          name?: string;
        };
        const botIds =
          Array.isArray(body.botIds) && body.botIds.length > 0
            ? body.botIds
            : [body.botId ?? "default"];
        let defaultTitle = "Chat with Rally";
        if (botIds.length > 1) {
          const allBots = await store.listBots(orgId);
          const names = botIds.map(
            (id) => allBots.find((b) => b.id === id)?.name ?? id,
          );
          defaultTitle = names.join(", ");
        } else {
          const singleBot = await store.getBot(orgId, botIds[0] ?? "default");
          if (singleBot) {
            defaultTitle = `Chat with ${singleBot.name}`;
          }
        }
        const created = await store.createConversation({
          id: crypto.randomUUID(),
          orgId,
          userId: user.id,
          botId: botIds[0] ?? "default",
          botIds,
          title: body.name?.trim() || body.title?.trim() || defaultTitle,
        });
        return json(req, { conversation: formatConversation(created) }, 201);
      }
    }

    const convMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/conversations\/([^/]+)$/,
    );
    if (convMatch) {
      const orgId = decodeURIComponent(convMatch[1] ?? "default");
      const convId = decodeURIComponent(convMatch[2] ?? "");
      if (method === "GET") {
        const found = await store.getConversation(orgId, user.id, convId);
        if (!found) {
          return json(req, { error: "Conversation not found" }, 404);
        }
        return json(req, { conversation: formatConversation(found) });
      }
      if (method === "PATCH") {
        const body = (await req.json().catch(() => ({}))) as {
          title?: string | null;
        };
        if (typeof body.title === "string" && body.title.trim()) {
          const updated = await store.updateConversationTitle(
            orgId,
            user.id,
            convId,
            body.title.trim(),
          );
          if (!updated) {
            return json(req, { error: "Conversation not found" }, 404);
          }
          return json(req, { conversation: formatConversation(updated) });
        }
        const found = await store.getConversation(orgId, user.id, convId);
        if (!found) {
          return json(req, { error: "Conversation not found" }, 404);
        }
        return json(req, { conversation: formatConversation(found) });
      }
    }

    const convMembersMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/conversations\/([^/]+)\/members$/,
    );
    if (convMembersMatch && method === "GET") {
      const orgId = decodeURIComponent(convMembersMatch[1] ?? "default");
      const convId = decodeURIComponent(convMembersMatch[2] ?? "");
      const found = await store.getConversation(orgId, user.id, convId);
      const botIds = found ? parseBotIds(found) : ["default"];
      const allBots = await store.listBots(orgId);
      const botMembers = botIds.map((id) => ({
        kind: "bot",
        id,
        name: allBots.find((b) => b.id === id)?.name ?? id,
      }));
      return json(req, {
        members: [
          ...botMembers,
          {
            kind: "person",
            id: user.id,
            name: user.name,
            email: user.email,
            creator: true,
          },
        ],
        nextCursor: null,
      });
    }

    const convMessagesMatch = pathname.match(
      /^\/api\/v2\/organizations\/([^/]+)\/conversations\/([^/]+)\/messages$/,
    );
    if (convMessagesMatch) {
      const orgId = decodeURIComponent(convMessagesMatch[1] ?? "default");
      const convId = decodeURIComponent(convMessagesMatch[2] ?? "");
      if (method === "GET") {
        const rows = await store.listMessages(convId);
        return json(req, {
          messages: rows.map((m) => ({
            id: m.id,
            role: m.role,
            personId: m.person_id,
            botId: m.bot_id,
            text: m.text,
            status: m.status,
            createdAt: m.created_at,
          })),
          nextCursor: null,
        });
      }
      if (method === "POST") {
        const found = await store.getConversation(orgId, user.id, convId);
        if (!found) {
          return json(req, { error: "Conversation not found" }, 404);
        }
        const body = (await req.json().catch(() => ({}))) as {
          id?: string;
          text?: string;
          botId?: string | null;
        };
        const text = body.text?.trim() ?? "";
        if (!text) {
          return json(req, { error: "text is required" }, 400);
        }
        const saved = await store.saveMessage({
          id: body.id || crypto.randomUUID(),
          conversationId: convId,
          personId: user.id,
          botId: null,
          role: "user",
          text,
          status: "completed",
        });
        const convBots = parseBotIds(found);
        const targetBotIds =
          body.botId && convBots.includes(body.botId)
            ? [body.botId]
            : convBots;
        void runGroupReplies({
          orgId,
          conversationId: convId,
          userId: user.id,
          targetBotIds,
        });
        return json(
          req,
          {
            message: {
              id: saved.id,
              role: saved.role,
              personId: saved.person_id,
              botId: saved.bot_id,
              text: saved.text,
              status: saved.status,
              createdAt: saved.created_at,
            },
          },
          201,
        );
      }
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/conversations\/[^/]+\/refused-turns$/.test(
        pathname,
      )
    ) {
      return json(req, { refusedTurns: [], nextCursor: null });
    }

    // Approval preferences & org settings (Approvals & Questions inbox)
    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/people\/[^/]+\/approval-preferences$/.test(
        pathname,
      )
    ) {
      return json(req, {
        enabled: true,
        autoReview: true,
        hostCommands: "ask",
        effectiveHostCommands: "ask",
      });
    }

    if (
      method === "GET" &&
      /^\/api\/v2\/organizations\/[^/]+\/approval-settings$/.test(pathname)
    ) {
      return json(req, {
        enforceAutoReview: false,
        customRulesEnabled: true,
        hostCommandsCap: "allow",
        actionKinds: {},
      });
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
      "conversation-grants": { conversationGrants: [], nextCursor: null },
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
