import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import {
  checkRateLimit,
  cleanupExpiredVerificationCodes,
  getClientIp,
  handlePrismaRouteError,
  readJsonBody,
  timingSafeCodeEqual,
} from "@/lib/security";
import { getAuthError, normalizeLocale, type AuthErrorKey } from "@/lib/auth-errors";

const resetSchema = z.object({
  identifier: z.string().trim().min(1, "IDENTIFIER_REQUIRED").max(120),
  code: z.string().trim().regex(/^\d{6}$/, "INVALID_CODE_FORMAT"),
  newPassword: z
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
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      const code = parsed.error.issues[0]?.message as AuthErrorKey | undefined;
      return NextResponse.json(
        { error: getAuthError(locale, code || "RESET_FAILED") },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit(`reset-password:ip:${clientIp}`, 20, 15 * 60 * 1000);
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

    const verification = await prisma.emailVerificationCode.findFirst({
      where: {
        email: user.email,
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

    const passwordHash = await hashPassword(parsed.data.newPassword);

    await prisma.$transaction(async (tx) => {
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
        where: { email: user.email, used: false },
        data: { used: true },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
    });

    await cleanupExpiredVerificationCodes();

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === CODE_CONSUMED_ERROR) {
      return NextResponse.json(
        { error: getAuthError(locale, "CODE_INVALID_OR_EXPIRED") },
        { status: 400 }
      );
    }
    return handlePrismaRouteError(err, getAuthError(locale, "RESET_FAILED"));
  }
}
