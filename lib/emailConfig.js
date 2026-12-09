const emailConfig = {
  service: process.env.SMTP_SERVICE || "gmail",
  user: process.env.SMTP_USER || "",
  password: (process.env.SMTP_PASSWORD || "").replace(/\s/g, ""),
  from: process.env.SMTP_FROM || "",
};

export default emailConfig;
