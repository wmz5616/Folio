import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const VALID_CATEGORIES = new Set(["BUG", "ACCOUNT", "PERFORMANCE", "OTHER"]);
const FEEDBACK_RECIPIENT_EMAIL =
  process.env.SUPPORT_FEEDBACK_EMAIL?.trim() || "3406333240@qq.com";

async function dispatchFeedbackEmail(params: {
  ticketId: string;
  username: string;
  userEmail: string;
  category: string;
  description: string;
  diagnostics?: Record<string, unknown>;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;
  const from =
    process.env.SUPPORT_FROM_EMAIL?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    "Folio <Folio@supernanyuan.com>";
  const subject = `[Folio Feedback #${params.ticketId.slice(-6).toUpperCase()}] ${params.category} - @${params.username}`;
  const textLines = [
    `工单编号: #${params.ticketId.slice(-6).toUpperCase()} (${params.ticketId})`,
    `提交用户: @${params.username} (${params.userEmail})`,
    `分类: ${params.category}`,
    "",
    "反馈内容:",
    params.description,
  ];
  if (params.diagnostics) {
    textLines.push("", "诊断信息:", JSON.stringify(params.diagnostics, null, 2));
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [FEEDBACK_RECIPIENT_EMAIL],
        subject,
        text: textLines.join("\n"),
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[support/tickets] Resend failed (${res.status}): ${errText}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[support/tickets] Resend network error:", err);
    return false;
  }
}

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rows = await prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        category: true,
        description: true,
        includeDiagnostics: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      tickets: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load support tickets");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody<{
      category?: string;
      description?: string;
      includeDiagnostics?: boolean;
      diagnostics?: Record<string, unknown>;
    }>(req);

    const description =
      typeof body?.description === "string" ? body.description.trim() : "";
    if (!description) {
      return NextResponse.json({ error: "Description is required" }, { status: 400 });
    }
    if (description.length > 2000) {
      return NextResponse.json(
        { error: "Description too long (max 2000 characters)" },
        { status: 400 }
      );
    }

    const rawCat =
      typeof body?.category === "string" ? body.category.toUpperCase().trim() : "BUG";
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : "BUG";
    const includeDiagnostics = Boolean(body?.includeDiagnostics);

    const diagnosticsJson =
      includeDiagnostics &&
      body?.diagnostics &&
      typeof body.diagnostics === "object" &&
      !Array.isArray(body.diagnostics)
        ? (body.diagnostics as Prisma.InputJsonValue)
        : Prisma.JsonNull;

    const [ticket, reporter] = await Promise.all([
      prisma.supportTicket.create({
        data: {
          userId,
          category,
          description,
          includeDiagnostics,
          diagnosticsJson,
        },
        select: {
          id: true,
          category: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { username: true, email: true },
      }),
    ]);

    const emailDispatched = await dispatchFeedbackEmail({
      ticketId: ticket.id,
      username: reporter?.username || userId,
      userEmail: reporter?.email || "",
      category,
      description,
      diagnostics:
        includeDiagnostics && body?.diagnostics && typeof body.diagnostics === "object"
          ? body.diagnostics
          : undefined,
    });

    return NextResponse.json(
      {
        ticket: {
          ...ticket,
          createdAt: ticket.createdAt.toISOString(),
        },
        recipientEmail: FEEDBACK_RECIPIENT_EMAIL,
        emailDispatched,
      },
      { status: 201 }
    );
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to submit support ticket");
  }
}
