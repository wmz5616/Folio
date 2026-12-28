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
import { sendPasswordResetEmail } from "@/lib/email";
import { getAuthError, normalizeLocale } from "@/lib/auth-errors";

const forgotSchema = z.object({
  identifier: z.string().trim().min(1, "IDENTIFIER_REQUIRED").max(120),
  locale: z.string().optional(),
});

const COOLDOWN_MS = 60 * 1000;
const EXPIRES_MS = 10 * 60 * 1000;
const HOURLY_WINDOW_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_REQUESTS = 10;

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export async function POST(req: Request) {
  let locale = normalizeLocale(undefined);
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    locale = normalizeLocale(body?.locale);
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: getAuthError(locale, "IDENTIFIER_REQUIRED") },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit(
      `forgot-password:ip:${clientIp}`,
      MAX_IP_REQUESTS,
      IP_WINDOW_MS
    );
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: getAuthError(locale, "RATE_LIMITED", { seconds: ipLimit.retryAfterSec }) },
        { status: 429 }
      );
    }

    const idLower = parsed.data.identifier.toLowerCase();
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: idLower }, { username: idLower }] },
      select: { id: true, email: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: getAuthError(locale, "ACCOUNT_NOT_FOUND") },
        { status: 404 }
      );
    }

    const windowStart = new Date(Date.now() - HOURLY_WINDOW_MS);
    const recentCodes = await prisma.emailVerificationCode.findMany({
      where: { email: user.email, createdAt: { gt: windowStart } },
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

    await Promise.all([
      cleanupExpiredVerificationCodes(HOURLY_WINDOW_MS),
      prisma.emailVerificationCode.updateMany({
        where: { email: user.email, used: false },
        data: { used: true },
      }),
    ]);

    const code = crypto.randomInt(100000, 1000000).toString();
    const record = await prisma.emailVerificationCode.create({
      data: {
        email: user.email,
        code,
        expiresAt: new Date(Date.now() + EXPIRES_MS),
      },
    });

    try {
      await sendPasswordResetEmail(user.email, code, locale);
    } catch (mailErr) {
      console.error("POST /api/auth/forgot-password mail error:", mailErr);
      await prisma.emailVerificationCode.delete({ where: { id: record.id } }).catch(() => {});
      return NextResponse.json(
        { error: getAuthError(locale, "EMAIL_SEND_FAILED") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      maskedEmail: maskEmail(user.email),
    });
  } catch (err) {
    return handlePrismaRouteError(err, getAuthError(locale, "EMAIL_SEND_FAILED"));
  }
}
