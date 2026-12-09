import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { getUserDetails, getUsage } from "@/lib/userDb";

export async function GET() {
  const session = await requireSession();
  const [profile, usage] = await Promise.all([
    getUserDetails(session.masterId, session.userId),
    getUsage(session.masterId),
  ]);

  return NextResponse.json(
    {
      user: profile.user,
      usage: { search: usage.search, downloads: usage.downloads },
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } },
  );
}
