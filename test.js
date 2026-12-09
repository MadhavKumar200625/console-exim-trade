const { loadEnvConfig } = require("@next/env");
const nodemailer = require("nodemailer");

// Enter the address that should receive the test message.
const recipient = "madhavkumar@200625gmail.com";

loadEnvConfig(process.cwd());

const smtpUser = process.env.SMTP_USER || "";
const smtpPassword = (process.env.SMTP_PASSWORD || "").replace(/\s/g, "");
const smtpHost = process.env.SMTP_HOST || "";
const smtpService = process.env.SMTP_SERVICE || (smtpHost ? "" : "gmail");
const smtpPort = Number(process.env.SMTP_PORT) || undefined;
const smtpSecure = process.env.SMTP_SECURE === undefined
  ? smtpPort === 465
  : process.env.SMTP_SECURE.toLowerCase() === "true";

async function main() {
  if (!recipient || recipient === "enter-your-email@example.com") {
    throw new Error("Set the recipient address at the top of test.js first.");
  }
  if (!smtpUser || !smtpPassword || (!smtpHost && !smtpService)) {
    throw new Error("SMTP settings are incomplete. Check SMTP_USER, SMTP_PASSWORD, and SMTP_HOST or SMTP_SERVICE in .env.local.");
  }

  const transporter = nodemailer.createTransport({
    ...(smtpHost
      ? { host: smtpHost, port: smtpPort, secure: smtpSecure }
      : { service: smtpService }),
    auth: { user: smtpUser, pass: smtpPassword },
  });

  const result = await transporter.sendMail({
    from: process.env.SMTP_FROM || smtpUser,
    to: recipient,
    subject: "SMTP test email",
    text: "Your SMTP configuration is working. This is a test email.",
  });

  // console.log(`Test email sent to ${recipient}. Message ID: ${result.messageId}`);
}

main().catch((error) => {
  console.error(`Email test failed: ${error.message}`);
  process.exitCode = 1;
});
