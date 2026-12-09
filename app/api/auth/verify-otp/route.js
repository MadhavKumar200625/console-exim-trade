import { NextResponse } from "next/server";
import {
  clearPendingLogin,
  getPendingLogin,
  hashOtp,
  incrementPendingLoginAttempts,
  safeCompare,
  setSession,
} from "@/lib/session";
import { recordLogin } from "@/lib/userDb";
import { consumeRateLimit } from "@/lib/rateLimit";

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request) {
  console.info("[auth/verify-otp] Verification request received.");
  let body;
  try {
    body = await request.json();
  } catch {
    console.warn("[auth/verify-otp] Rejected malformed JSON request.");
    return NextResponse.json({ message: "Invalid verification request." }, { status: 400 });
  }
  const { otp } = body || {};
  let pending;
  try {
    pending = await getPendingLogin();
  } catch (error) {
    console.error("[auth/verify-otp] Could not read pending login:", error);
    return NextResponse.json({ message: "Unable to complete sign in right now." }, { status: 503 });
  }

  if (!pending?.otpHash) {
    console.warn("[auth/verify-otp] No valid pending OTP session.");
    return NextResponse.json({ message: "OTP session expired. Login again." }, { status: 401 });
  }

  if (Number(pending.attempts || 0) >= MAX_OTP_ATTEMPTS) {
    console.warn("[auth/verify-otp] Maximum OTP attempts reached.");
    try {
      await clearPendingLogin();
    } catch (error) {
      console.error("[auth/verify-otp] Could not clear exhausted OTP session:", error);
    }
    return NextResponse.json({ message: "Too many attempts. Login again." }, { status: 429 });
  }

  const otpLimit = consumeRateLimit(`otp:${pending.userId}:${pending.otpHash}`, MAX_OTP_ATTEMPTS, 10 * 60 * 1000);
  if (!otpLimit.allowed) {
    console.warn("[auth/verify-otp] OTP rate limit reached.");
    try {
      await clearPendingLogin();
    } catch (error) {
      console.error("[auth/verify-otp] Could not clear rate-limited OTP session:", error);
    }
    return NextResponse.json(
      { message: "Too many attempts. Login again." },
      { status: 429, headers: { "Retry-After": String(otpLimit.retryAfterSeconds) } },
    );
  }

  if (!/^\d{4}$/.test(String(otp || "")) || !safeCompare(hashOtp(otp), pending.otpHash)) {
    console.warn("[auth/verify-otp] OTP rejected.");
    try {
      await incrementPendingLoginAttempts(pending);
    } catch (error) {
      console.error("[auth/verify-otp] Could not update OTP attempt count:", error);
      return NextResponse.json({ message: "Unable to complete sign in right now." }, { status: 503 });
    }
    return NextResponse.json({ message: "Invalid OTP." }, { status: 401 });
  }

  try {
    console.info("[auth/verify-otp] OTP accepted; recording login.");
    await recordLogin(pending.email);
  } catch (error) {
    console.error("[auth/verify-otp] recordLogin failed:", error);
    return NextResponse.json({ message: "Unable to complete sign in right now." }, { status: 503 });
  }

  try {
    await setSession(pending);
    console.info("[auth/verify-otp] Session created.");
    await clearPendingLogin();
    console.info("[auth/verify-otp] Pending OTP session cleared; sign-in complete.");
  } catch (error) {
    console.error("[auth/verify-otp] Session finalization failed:", error);
    return NextResponse.json({ message: "Unable to complete sign in right now." }, { status: 503 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
