import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  checkRateLimit,
  cleanupExpiredVerificationCodes,
  getClientIp,
  handlePrismaRouteError,
  readJsonBody,
} from "@/lib/security";
import { sendVerificationEmail } from "@/lib/email";
import { getAuthError, normalizeLocale } from "@/lib/auth-errors";

const sendCodeSchema = z.object({
  email: z.string().trim().email("INVALID_EMAIL").max(120),
  locale: z.string().optional(),
});

const COOLDOWN_MS = 60 * 1000;
const EXPIRES_MS = 10 * 60 * 1000;
const HOURLY_WINDOW_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_REQUESTS = 10;

export async function POST(req: Request) {
  let locale = normalizeLocale(undefined);
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    locale = normalizeLocale(body?.locale);
    const parsed = sendCodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: getAuthError(locale, "INVALID_EMAIL") },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit(`send-code:ip:${clientIp}`, MAX_IP_REQUESTS, IP_WINDOW_MS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: getAuthError(locale, "RATE_LIMITED", { seconds: ipLimit.retryAfterSec }) },
        { status: 429 }
      );
    }

    const email = parsed.data.email.toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      return NextResponse.json(
        { error: getAuthError(locale, "EMAIL_ALREADY_REGISTERED") },
        { status: 409 }
      );
    }

    const windowStart = new Date(Date.now() - HOURLY_WINDOW_MS);
    const recentCodes = await prisma.emailVerificationCode.findMany({
      where: { email, createdAt: { gt: windowStart } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    const latestCode = recentCodes[0];
    if (latestCode) {
      const elapsed = Date.now() - latestCode.createdAt.getTime();
      if (elapsed < COOLDOWN_MS) {
        const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
        return NextResponse.json(
          { error: getAuthError(locale, "RATE_LIMITED", { seconds: waitSec }) },
          { status: 429 }
        );
      }
    }

    if (recentCodes.length >= MAX_CODES_PER_HOUR) {
      const oldestInWindow = recentCodes[recentCodes.length - 1];
      const waitSec = Math.max(
        60,
        Math.ceil((oldestInWindow.createdAt.getTime() + HOURLY_WINDOW_MS - Date.now()) / 1000)
      );
      return NextResponse.json(
        { error: getAuthError(locale, "RATE_LIMITED", { seconds: waitSec }) },
        { status: 429 }
      );
    }

    // Best-effort cleanup of old expired codes and invalidation of prior unused codes for this email
    await Promise.all([
      cleanupExpiredVerificationCodes(HOURLY_WINDOW_MS),
      prisma.emailVerificationCode.updateMany({
        where: { email, used: false },
        data: { used: true },
      }),
    ]);

    const code = crypto.randomInt(100000, 1000000).toString();
    const record = await prisma.emailVerificationCode.create({
      data: {
        email,
        code,
        expiresAt: new Date(Date.now() + EXPIRES_MS),
      },
    });

    try {
      await sendVerificationEmail(email, code, locale);
    } catch (mailErr) {
      console.error("POST /api/auth/send-code mail error:", mailErr);
      await prisma.emailVerificationCode.delete({ where: { id: record.id } }).catch(() => {});
      return NextResponse.json(
        { error: getAuthError(locale, "EMAIL_SEND_FAILED") },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, getAuthError(locale, "EMAIL_SEND_FAILED"));
  }
}
