import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  addSavedAccountId,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";
import {
  checkRateLimit,
  cleanupExpiredVerificationCodes,
  getClientIp,
  handlePrismaRouteError,
  readJsonBody,
} from "@/lib/security";
import { sendVerificationEmail } from "@/lib/email";
import { getAuthError, normalizeLocale } from "@/lib/auth-errors";

const sendSchema = z.object({
  action: z.literal("send"),
  email: z.string().trim().email().max(120),
  locale: z.string().optional(),
});

const verifySchema = z.object({
  action: z.literal("verify"),
  email: z.string().trim().email().max(120),
  code: z.string().trim().regex(/^\d{6}$/),
  locale: z.string().optional(),
});

const COOLDOWN_MS = 60 * 1000;
const EXPIRES_MS = 10 * 60 * 1000;
const HOURLY_WINDOW_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 6;

async function generateUniqueUsername(email: string): Promise<string> {
  const rawBase = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, 18);
  const base = rawBase.length >= 3 ? rawBase : `user_${crypto.randomBytes(3).toString("hex")}`;

  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? base : `${base}_${crypto.randomInt(100, 9999)}`;
    const exists = await prisma.user.findUnique({
      where: { username: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `user_${crypto.randomBytes(5).toString("hex")}`;
}

export async function POST(req: Request) {
  let locale = normalizeLocale(undefined);
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    locale = normalizeLocale(body?.locale);
    const action = body?.action;

    if (action === "send") {
      const parsed = sendSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: getAuthError(locale, "INVALID_EMAIL") },
          { status: 400 }
        );
      }

      const clientIp = getClientIp(req);
      const ipLimit = checkRateLimit(`email-otp:ip:${clientIp}`, 12, 15 * 60 * 1000);
      if (!ipLimit.allowed) {
        return NextResponse.json(
          { error: getAuthError(locale, "RATE_LIMITED", { seconds: ipLimit.retryAfterSec }) },
          { status: 429 }
        );
      }

      const email = parsed.data.email.toLowerCase();
      const windowStart = new Date(Date.now() - HOURLY_WINDOW_MS);
      const recentCodes = await prisma.emailVerificationCode.findMany({
        where: { email, createdAt: { gt: windowStart } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });

      const latest = recentCodes[0];
      if (latest) {
        const elapsed = Date.now() - latest.createdAt.getTime();
        if (elapsed < COOLDOWN_MS) {
          const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
          return NextResponse.json(
            { error: getAuthError(locale, "RATE_LIMITED", { seconds: waitSec }) },
            { status: 429 }
          );
        }
      }
      if (recentCodes.length >= MAX_CODES_PER_HOUR) {
        return NextResponse.json(
          { error: getAuthError(locale, "RATE_LIMITED", { seconds: 300 }) },
          { status: 429 }
        );
      }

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
        console.error("POST /api/auth/email-otp send error:", mailErr);
        await prisma.emailVerificationCode.delete({ where: { id: record.id } }).catch(() => {});
        return NextResponse.json(
          { error: getAuthError(locale, "EMAIL_SEND_FAILED") },
          { status: 500 }
        );
      }

      return NextResponse.json({ ok: true, cooldownSec: 60 });
    }

    if (action === "verify") {
      const parsed = verifySchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: locale.startsWith("zh")
              ? "验证码格式不正确，请输入 6 位数字"
              : "Invalid verification code",
          },
          { status: 400 }
        );
      }

      const email = parsed.data.email.toLowerCase();
      const code = parsed.data.code;

      const record = await prisma.emailVerificationCode.findFirst({
        where: {
          email,
          code,
          used: false,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      });

      if (!record) {
        return NextResponse.json(
          {
            error: locale.startsWith("zh")
              ? "验证码无效或已过期，请重新获取"
              : "Verification code is invalid or expired",
          },
          { status: 400 }
        );
      }

      await prisma.emailVerificationCode.update({
        where: { id: record.id },
        data: { used: true },
      });

      let user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, username: true, fullName: true, avatarUrl: true },
      });

      if (!user) {
        const username = await generateUniqueUsername(email);
        const randomHash = await hashPassword(crypto.randomBytes(24).toString("hex"));
        user = await prisma.user.create({
          data: {
            email,
            username,
            fullName: username,
            passwordHash: randomHash,
            avatarUrl: "",
          },
          select: { id: true, username: true, fullName: true, avatarUrl: true },
        });
      }

      await Promise.all([setSessionCookie(user.id), addSavedAccountId(user.id)]);
      return NextResponse.json({ ok: true, user });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return handlePrismaRouteError(err, "Email OTP login failed");
  }
}
