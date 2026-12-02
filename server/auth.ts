import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { store, type UserRecord } from "./db";

export const SESSION_COOKIE_NAME = "phantasy_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export function isMultiUserMode(): boolean {
  return (
    process.env.PHANTASY_MULTI_USER === "true" ||
    process.env.NODE_ENV === "production"
  );
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function extractSessionToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE_NAME) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

const LOCAL_DEV_USER: UserRecord = {
  id: "local-user",
  email: "you@phantasy.local",
  name: "Creator",
  password_hash: "",
  role: "owner",
  created_at: "2026-01-01T00:00:00.000Z",
};

export async function resolveRequestUser(
  req: Request,
): Promise<UserRecord | null> {
  const token = extractSessionToken(req);
  if (token) {
    const user = await store.findSessionUser(hashSessionToken(token));
    if (user) return user;
  }
  if (!isMultiUserMode()) {
    return LOCAL_DEV_USER;
  }
  return null;
}

export async function issueSessionToken(userId: string): Promise<string> {
  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await store.createSession({
    tokenHash: hashSessionToken(rawToken),
    userId,
    expiresAt,
  });
  return rawToken;
}

export async function issueSessionCookie(userId: string): Promise<string> {
  const rawToken = await issueSessionToken(userId);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Sliding-window in-memory rate limiter per IP + bucket. */
const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (buckets.get(key) ?? []).filter((t) => t > cutoff);
  if (timestamps.length >= limit) {
    buckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  buckets.set(key, timestamps);
  return true;
}

export type CloudHandoffPayload = {
  sub: string;
  email: string;
  name: string;
  exp: number;
};

export function verifyCloudHandoffToken(
  token: string,
): CloudHandoffPayload | null {
  const secret =
    process.env.PHANTASY_CLOUD_HANDOFF_SECRET ||
    (process.env.NODE_ENV === "production"
      ? ""
      : "phantasy-dev-handoff-secret");
  if (!secret) return null;

  const [payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as CloudHandoffPayload;
    if (!parsed.sub || !parsed.email || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "127.0.0.1"
  );
}
