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
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid sign-in request." }, { status: 400 });
  }
  const { email, password } = body || {};

  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return NextResponse.json({ message: "Email and password are required." }, { status: 400 });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (normalizedEmail.length > 320 || password.length > 1024) {
    return NextResponse.json({ message: "Invalid sign-in request." }, { status: 400 });
  }
  const loginLimit = consumeRateLimit(`login:${normalizedEmail}`, 10, 10 * 60 * 1000);
  if (!loginLimit.allowed) {
    return NextResponse.json(
      { message: "Too many sign-in attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(loginLimit.retryAfterSeconds) } },
    );
  }

  let user;
  try {
    ({ user } = await verifyUserPassword(normalizedEmail, password));
  } catch {
    return NextResponse.json({ message: "Unable to sign in right now." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ message: "Invalid login details." }, { status: 401 });
  }

  if (!isEmailConfigured()) {
    return NextResponse.json({ message: "Email verification is currently unavailable." }, { status: 503 });
  }

  const otpSendLimit = consumeRateLimit(`otp-send:${user.userId}`, 3, 15 * 60 * 1000);
  if (!otpSendLimit.allowed) {
    return NextResponse.json(
      { message: "Too many verification codes requested. Try again later." },
      { status: 429, headers: { "Retry-After": String(otpSendLimit.retryAfterSeconds) } },
    );
  }

  const otp = generateOtp();
  let deliveryStep = "database OTP insert";
  try {
    await insertMailOtp(otp, user.email);
    deliveryStep = "SMTP email delivery";
    const delivery = await sendOtpEmail(user.email, otp);
    if (!delivery.sent) throw new Error("SMTP is not configured.");
    deliveryStep = "pending login setup";
    await setPendingLogin(user, hashOtp(otp));
  } catch (error) {
    console.error(`[auth/login] Failed during ${deliveryStep}:`, error);
    return NextResponse.json({ message: "Unable to send a verification code right now." }, { status: 503 });
  }

  return NextResponse.json({
    message: "Enter the verification code to continue.",
    otpRequired: true,
  });
}
