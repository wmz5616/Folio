import { NextResponse } from "next/server";
import { FeedbackType, ReportTargetType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const VALID_TARGET_TYPES = new Set<string>(["POST", "REEL", "COMMENT", "USER"]);
const VALID_REASONS = new Set<string>([
  "SPAM",
  "INAPPROPRIATE",
  "FRAUD",
  "HARASSMENT",
  "MISINFORMATION",
  "OTHER",
]);

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rows = await prisma.report.findMany({
      where: { reporterId: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        targetType: true,
        targetId: true,
        reason: true,
        details: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      reports: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load reports");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody<{
      targetType?: string;
      targetId?: string;
      reason?: string;
      details?: string;
    }>(req);

    const rawType = typeof body?.targetType === "string" ? body.targetType.toUpperCase() : "";
    const targetId = typeof body?.targetId === "string" ? body.targetId.trim() : "";
    const rawReason = typeof body?.reason === "string" ? body.reason.toUpperCase().trim() : "";
    const details =
      typeof body?.details === "string" && body.details.trim()
        ? body.details.trim().slice(0, 500)
        : null;

    if (!VALID_TARGET_TYPES.has(rawType) || !targetId) {
      return NextResponse.json({ error: "Invalid report target" }, { status: 400 });
    }

    const reason = VALID_REASONS.has(rawReason) ? rawReason : "OTHER";
    const targetType = rawType as ReportTargetType;

    // Deduplicate same user + same target within 24h
    const since24h = new Date(Date.now() - 24 * 3600 * 1000);
    const existing = await prisma.report.findFirst({
      where: {
        reporterId: userId,
        targetType,
        targetId,
        createdAt: { gte: since24h },
      },
      select: { id: true },
    });

    const report = existing
      ? await prisma.report.update({
          where: { id: existing.id },
          data: { reason, details },
        })
      : await prisma.report.create({
          data: {
            reporterId: userId,
            targetType,
            targetId,
            reason,
            details,
          },
        });

    // Automatically deprioritize reported POST/REEL for the reporter
    if (targetType === ReportTargetType.POST || targetType === ReportTargetType.REEL) {
      const existingFeedback = await prisma.userFeedback.findFirst({
        where: {
          userId,
          postId: targetId,
          type: FeedbackType.NOT_INTERESTED,
        },
        select: { id: true },
      });
      if (!existingFeedback) {
        await prisma.userFeedback
          .create({
            data: {
              userId,
              postId: targetId,
              type: FeedbackType.NOT_INTERESTED,
            },
          })
          .catch(() => {});
      }
    }

    return NextResponse.json(
      {
        report: {
          id: report.id,
          targetType: report.targetType,
          targetId: report.targetId,
          reason: report.reason,
          status: report.status,
          createdAt: report.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to submit report");
  }
}
