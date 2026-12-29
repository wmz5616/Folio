import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { canAccessUserContent, handlePrismaRouteError } from "@/lib/security";
import type { HighlightDTO } from "@/types/instagram";

export async function GET(
  _req: Request,
  context: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await context.params;
    const currentUserId = await getCurrentUserId();

    const target = await prisma.user.findUnique({
      where: { username: decodeURIComponent(username) },
      select: { id: true },
    });
    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const access = await canAccessUserContent(currentUserId, target.id);
    if (!access.allowed) {
      return NextResponse.json({ highlights: [] });
    }

    const rows = await prisma.highlight.findMany({
      where: { userId: target.id },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          orderBy: { orderIndex: "asc" },
        },
      },
    });

    const highlights: HighlightDTO[] = rows.map((h) => ({
      id: h.id,
      userId: h.userId,
      title: h.title,
      coverUrl: h.coverUrl,
      createdAt: h.createdAt.toISOString(),
      items: h.items.map((it) => ({
        id: it.id,
        mediaUrl: it.mediaUrl,
        mediaType: it.mediaType,
        caption: it.caption,
        orderIndex: it.orderIndex,
        createdAt: it.createdAt.toISOString(),
      })),
    }));

    return NextResponse.json({ highlights });
  } catch (err) {
    return handlePrismaRouteError(err, "GET /api/users/[username]/highlights");
  }
}
