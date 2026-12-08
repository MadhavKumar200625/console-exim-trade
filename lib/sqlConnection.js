const sqlConfig = {
  user: process.env.SQL_USER || "",
  password: process.env.SQL_PASSWORD || "",
  server: process.env.SQL_SERVER || "",
  database: process.env.SQL_DATABASE || "",
  port: Number(process.env.SQL_PORT || 1433),
  options: {
    encrypt: process.env.SQL_ENCRYPT === "true",
    trustServerCertificate: process.env.SQL_TRUST_SERVER_CERTIFICATE !== "false",
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

export default sqlConfig;
