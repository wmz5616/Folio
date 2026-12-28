import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import {
  checkRateLimit,
  cleanupExpiredVerificationCodes,
  getClientIp,
  handlePrismaRouteError,
  readJsonBody,
  timingSafeCodeEqual,
} from "@/lib/security";
import { getAuthError, normalizeLocale, type AuthErrorKey } from "@/lib/auth-errors";

const registerSchema = z.object({
  email: z.string().trim().email("INVALID_EMAIL").max(120),
  code: z.string().trim().regex(/^\d{6}$/, "INVALID_CODE_FORMAT"),
  fullName: z.string().trim().min(1, "FULL_NAME_REQUIRED").max(80),
  username: z
    .string()
    .trim()
    .min(3, "USERNAME_TOO_SHORT")
    .max(30)
    .regex(/^[a-zA-Z0-9._]+$/, "USERNAME_INVALID"),
  password: z
    .string()
    .min(6, "PASSWORD_TOO_SHORT")
    .max(72, "PASSWORD_TOO_LONG"),
  locale: z.string().optional(),
});

const CODE_CONSUMED_ERROR = "CODE_CONSUMED";
const MAX_VERIFY_ATTEMPTS_PER_CODE = 5;
const VERIFY_WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request) {
  let locale = normalizeLocale(undefined);
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    locale = normalizeLocale(body?.locale);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      const code = parsed.error.issues[0]?.message as AuthErrorKey | undefined;
      return NextResponse.json(
        { error: getAuthError(locale, code || "REGISTRATION_FAILED") },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit(`register:ip:${clientIp}`, 20, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: getAuthError(locale, "RATE_LIMITED", { seconds: ipLimit.retryAfterSec }) },
        { status: 429 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const username = parsed.data.username.toLowerCase();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: getAuthError(
            locale,
            existing.username === username ? "USERNAME_TAKEN" : "EMAIL_ALREADY_REGISTERED"
          ),
        },
        { status: 409 }
      );
    }

    const verification = await prisma.emailVerificationCode.findFirst({
      where: {
        email,
        used: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!verification) {
      return NextResponse.json(
        { error: getAuthError(locale, "CODE_INVALID_OR_EXPIRED") },
        { status: 400 }
      );
    }

    if (!timingSafeCodeEqual(verification.code, parsed.data.code)) {
      const attempt = checkRateLimit(
        `verify-fail:code:${verification.id}`,
        MAX_VERIFY_ATTEMPTS_PER_CODE,
        VERIFY_WINDOW_MS
      );
      if (!attempt.allowed) {
        await prisma.emailVerificationCode
          .update({ where: { id: verification.id }, data: { used: true } })
          .catch(() => {});
      }
      return NextResponse.json(
        { error: getAuthError(locale, "CODE_INVALID_OR_EXPIRED") },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const user = await prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationCode.updateMany({
        where: {
          id: verification.id,
          used: false,
          expiresAt: { gt: new Date() },
        },
        data: { used: true },
      });
      if (consumed.count !== 1) {
        throw new Error(CODE_CONSUMED_ERROR);
      }

      await tx.emailVerificationCode.updateMany({
        where: { email, used: false },
        data: { used: true },
      });

      return tx.user.create({
        data: {
          email,
          username,
          fullName: parsed.data.fullName,
          passwordHash,
          avatarUrl: "",
          languagePreference: locale,
        },
        select: {
          id: true,
          username: true,
          email: true,
          fullName: true,
          bio: true,
          website: true,
          avatarUrl: true,
          isVerified: true,
          isPrivate: true,
          themePreference: true,
          languagePreference: true,
        },
      });
    });

    await cleanupExpiredVerificationCodes();

    const token = await setSessionCookie(user.id);
    return NextResponse.json({ token, user }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === CODE_CONSUMED_ERROR) {
      return NextResponse.json(
        { error: getAuthError(locale, "CODE_INVALID_OR_EXPIRED") },
        { status: 400 }
      );
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const target = String(err.meta?.target || "");
      const key: AuthErrorKey = target.includes("username")
        ? "USERNAME_TAKEN"
        : "EMAIL_ALREADY_REGISTERED";
      return NextResponse.json({ error: getAuthError(locale, key) }, { status: 409 });
    }
    return handlePrismaRouteError(err, getAuthError(locale, "REGISTRATION_FAILED"));
  }
}
