import "server-only";
import { NextResponse } from "next/server";

export function upstreamJson(data, init) {
  const response = NextResponse.json(data, init);
  response.headers.set(
    "Cache-Control",
    response.status >= 200 && response.status < 300
      ? "private, max-age=300"
      : "private, no-store, max-age=0",
  );
  if (response.status >= 200 && response.status < 300) {
    response.headers.set("Vary", "Cookie");
  }
  return response;
}
