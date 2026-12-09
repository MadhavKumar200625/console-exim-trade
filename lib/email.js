import nodemailer from "nodemailer";
import emailConfig from "./emailConfig";

export function isEmailConfigured() {
  return Boolean(emailConfig.service && emailConfig.user && emailConfig.password);
}

export async function sendOtpEmail(to, otp) {
  if (!isEmailConfigured()) {
    return {
      sent: false,
      message: "Email is not configured. Set SMTP_USER and SMTP_PASSWORD.",
    };
  }

  const transporter = nodemailer.createTransport({
    service: emailConfig.service,
    auth: {
      user: emailConfig.user,
      pass: emailConfig.password,
    },
  });

  await transporter.sendMail({
    from: emailConfig.from || emailConfig.user,
    to,
    subject: "Your Console login OTP",
    text: `Your Console login OTP is ${otp}. It expires in 10 minutes.`,
  });

  return { sent: true };
}
