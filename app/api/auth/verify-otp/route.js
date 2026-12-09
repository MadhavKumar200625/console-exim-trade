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
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid verification request." }, { status: 400 });
  }
  const { otp } = body || {};
  const pending = await getPendingLogin();

  if (!pending?.otpHash) {
    return NextResponse.json({ message: "OTP session expired. Login again." }, { status: 401 });
  }

  if (Number(pending.attempts || 0) >= MAX_OTP_ATTEMPTS) {
    await clearPendingLogin();
    return NextResponse.json({ message: "Too many attempts. Login again." }, { status: 429 });
  }

  const otpLimit = consumeRateLimit(`otp:${pending.userId}:${pending.otpHash}`, MAX_OTP_ATTEMPTS, 10 * 60 * 1000);
  if (!otpLimit.allowed) {
    await clearPendingLogin();
    return NextResponse.json(
      { message: "Too many attempts. Login again." },
      { status: 429, headers: { "Retry-After": String(otpLimit.retryAfterSeconds) } },
    );
  }

  if (!/^\d{4}$/.test(String(otp || "")) || !safeCompare(hashOtp(otp), pending.otpHash)) {
    await incrementPendingLoginAttempts(pending);
    return NextResponse.json({ message: "Invalid OTP." }, { status: 401 });
  }

  try {
    await recordLogin(pending.email);
  } catch {
    return NextResponse.json({ message: "Unable to complete sign in right now." }, { status: 503 });
  }

  await setSession(pending);
  await clearPendingLogin();

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
