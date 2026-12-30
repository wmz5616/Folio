import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { touchUserPresence } from "@/lib/presence";

export async function POST() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const lastActiveAt = await touchUserPresence(userId);
  return NextResponse.json({ ok: true, lastActiveAt });
}
