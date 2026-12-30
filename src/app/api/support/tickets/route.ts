import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const VALID_CATEGORIES = new Set(["BUG", "ACCOUNT", "PERFORMANCE", "OTHER"]);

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

    const ticket = await prisma.supportTicket.create({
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
    });

    return NextResponse.json(
      {
        ticket: {
          ...ticket,
          createdAt: ticket.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to submit support ticket");
  }
}
