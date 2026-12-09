import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { hashOtp, setPendingLogin } from "@/lib/session";
import { insertMailOtp, verifyUserPassword } from "@/lib/userDb";
import { isEmailConfigured, sendOtpEmail } from "@/lib/email";
import { consumeRateLimit } from "@/lib/rateLimit";

function generateOtp() {
  const digits = [];
  while (digits.length < 4) {
    const digit = String(randomInt(0, 10));
    if (!digits.includes(digit)) digits.push(digit);
  }
  return digits.join("");
}

export async function POST(request) {
  console.info("[auth/login] Sign-in request received.");
  let body;
  try {
    body = await request.json();
  } catch {
    console.warn("[auth/login] Rejected malformed JSON request.");
    return NextResponse.json({ message: "Invalid sign-in request." }, { status: 400 });
  }
  const { email, password } = body || {};

  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    console.warn("[auth/login] Rejected request with missing credentials.");
    return NextResponse.json({ message: "Email and password are required." }, { status: 400 });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (normalizedEmail.length > 320 || password.length > 1024) {
    console.warn("[auth/login] Rejected request with oversized credentials.");
    return NextResponse.json({ message: "Invalid sign-in request." }, { status: 400 });
  }
  const loginLimit = consumeRateLimit(`login:${normalizedEmail}`, 10, 10 * 60 * 1000);
  if (!loginLimit.allowed) {
    console.warn("[auth/login] Login rate limit reached.");
    return NextResponse.json(
      { message: "Too many sign-in attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(loginLimit.retryAfterSeconds) } },
    );
  }

  let user;
  try {
    console.info("[auth/login] Checking credentials.");
    ({ user } = await verifyUserPassword(normalizedEmail, password));
  } catch (error) {
    console.error("[auth/login] Credential check failed:", error);
    return NextResponse.json({ message: "Unable to sign in right now." }, { status: 503 });
  }
  if (!user) {
    console.warn("[auth/login] Credential check rejected sign-in.");
    return NextResponse.json({ message: "Invalid login details." }, { status: 401 });
  }

  if (!isEmailConfigured()) {
    console.error("[auth/login] Email verification unavailable: SMTP is not configured.");
    return NextResponse.json({ message: "Email verification is currently unavailable." }, { status: 503 });
  }

  const otpSendLimit = consumeRateLimit(`otp-send:${user.userId}`, 3, 15 * 60 * 1000);
  if (!otpSendLimit.allowed) {
    console.warn("[auth/login] OTP send rate limit reached.");
    return NextResponse.json(
      { message: "Too many verification codes requested. Try again later." },
      { status: 429, headers: { "Retry-After": String(otpSendLimit.retryAfterSeconds) } },
    );
  }

  const otp = generateOtp();
  console.info("[auth/login] Credentials accepted; starting OTP delivery.");
  let deliveryStep = "database OTP insert";
  try {
    await insertMailOtp(otp, user.email);
    console.info("[auth/login] OTP database insert completed.");
    deliveryStep = "SMTP email delivery";
    const delivery = await sendOtpEmail(user.email, otp);
    if (!delivery.sent) throw new Error("SMTP is not configured.");
    console.info("[auth/login] OTP email delivery completed.");
    deliveryStep = "pending login setup";
    await setPendingLogin(user, hashOtp(otp));
    console.info("[auth/login] Pending OTP session created.");
  } catch (error) {
    console.error(`[auth/login] Failed during ${deliveryStep}:`, error);
    return NextResponse.json({ message: "Unable to send a verification code right now." }, { status: 503 });
  }

  console.info("[auth/login] OTP challenge returned to client.");
  return NextResponse.json({
    message: "Enter the verification code to continue.",
    otpRequired: true,
  });
}
