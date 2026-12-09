import { cookies } from "next/headers";
import crypto from "node:crypto";

const SESSION_COOKIE = "console_session";
const PENDING_COOKIE = "console_pending_login";
const OTP_TTL_SECONDS = 10 * 60;
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const JWE_HEADER = Buffer.from(JSON.stringify({ alg: "dir", enc: "A256GCM", typ: "JWT" })).toString(
  "base64url",
);

function getEncryptionKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("AUTH_SECRET must be configured with at least 32 bytes.");
  }
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

// Compact JWE (dir + A256GCM): claims stay encrypted even if the cookie is
// copied from a browser's network inspector. The cookie remains a bearer token.
function encodeJwt(claims) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(JWE_HEADER, "ascii"));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(claims), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [JWE_HEADER, "", iv.toString("base64url"), ciphertext.toString("base64url"), tag.toString("base64url")].join(
    ".",
  );
}

function decodeJwt(token, expectedType) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 5 || parts[0] !== JWE_HEADER || parts[1] !== "") return null;
    const iv = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    const tag = Buffer.from(parts[4], "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAAD(Buffer.from(parts[0], "ascii"));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const claims = JSON.parse(plaintext);
    if (claims.typ !== expectedType || !Number.isInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function getSession() {
  const store = await cookies();
  const claims = decodeJwt(store.get(SESSION_COOKIE)?.value, "session");
  if (!claims) return null;
  const masterId = Number(claims.mid);
  const userId = Number(claims.sub);
  if (!Number.isSafeInteger(masterId) || masterId <= 0 || !Number.isSafeInteger(userId) || userId <= 0) {
    return null;
  }
  return { masterId, userId, exp: claims.exp * 1000 };
}

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    const error = new Error("Authentication required.");
    error.status = 401;
    throw error;
  }
  return session;
}

export function isSessionTokenValid(token) {
  const claims = decodeJwt(token, "session");
  return Boolean(
    claims &&
      Number.isSafeInteger(Number(claims.mid)) &&
      Number(claims.mid) > 0 &&
      Number.isSafeInteger(Number(claims.sub)) &&
      Number(claims.sub) > 0,
  );
}

export async function setSession(user) {
  const now = Math.floor(Date.now() / 1000);
  const token = encodeJwt({
    typ: "session",
    sub: Number(user.userId),
    mid: Number(user.masterId),
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_SECONDS));
}

export async function clearSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(PENDING_COOKIE);
}

export async function setPendingLogin(user, otpHash, attempts = 0, expiresAt) {
  const now = Math.floor(Date.now() / 1000);
  const exp = expiresAt ? Math.floor(expiresAt / 1000) : now + OTP_TTL_SECONDS;
  const token = encodeJwt({
    typ: "pending",
    sub: Number(user.userId),
    mid: Number(user.masterId),
    email: String(user.email),
    otpHash,
    attempts,
    iat: now,
    exp,
  });
  const store = await cookies();
  store.set(PENDING_COOKIE, token, cookieOptions(Math.max(0, exp - now)));
}

export async function getPendingLogin() {
  const store = await cookies();
  const claims = decodeJwt(store.get(PENDING_COOKIE)?.value, "pending");
  if (!claims || !/^\S+@\S+\.\S+$/.test(claims.email) || !/^[a-f0-9]{64}$/.test(claims.otpHash || "")) {
    return null;
  }
  const masterId = Number(claims.mid);
  const userId = Number(claims.sub);
  if (!Number.isSafeInteger(masterId) || masterId <= 0 || !Number.isSafeInteger(userId) || userId <= 0) {
    return null;
  }
  return {
    masterId,
    userId,
    email: claims.email,
    otpHash: claims.otpHash,
    attempts: Number(claims.attempts || 0),
    exp: claims.exp * 1000,
  };
}

export async function incrementPendingLoginAttempts(pending) {
  await setPendingLogin(
    pending,
    pending.otpHash,
    Number(pending.attempts || 0) + 1,
    pending.exp,
  );
}

export async function clearPendingLogin() {
  const store = await cookies();
  store.delete(PENDING_COOKIE);
}

export function hashOtp(otp) {
  return crypto.createHash("sha256").update(String(otp)).digest("hex");
}

export function legacyPasswordHash(password) {
  return crypto
    .createHash("sha256")
    .update(String(password).trim(), "utf8")
    .digest("hex")
    .toUpperCase()
    .match(/.{1,2}/g)
    .join("-");
}

export function safeCompare(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
