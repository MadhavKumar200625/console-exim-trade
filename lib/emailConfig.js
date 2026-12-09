const emailConfig = {
  service: process.env.SMTP_SERVICE || "",
  host: process.env.SMTP_HOST || "",
  port: Number(process.env.SMTP_PORT) || undefined,
  secure: process.env.SMTP_SECURE === undefined
    ? undefined
    : process.env.SMTP_SECURE.toLowerCase() === "true",
  user: process.env.SMTP_USER || "",
  password: (process.env.SMTP_PASSWORD || "").replace(/\s/g, ""),
  from: process.env.SMTP_FROM || "",
};

export default emailConfig;
