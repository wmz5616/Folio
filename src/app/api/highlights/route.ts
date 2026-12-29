import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { readJsonBody, handlePrismaRouteError } from "@/lib/security";
import type { HighlightDTO } from "@/types/instagram";

const createHighlightSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(40),
  coverUrl: z.string().trim().min(1).max(2048).optional(),
  items: z
    .array(
      z.object({
        mediaUrl: z.string().trim().min(1).max(2048),
        mediaType: z.enum(["IMAGE", "VIDEO"]).optional().default("IMAGE"),
        caption: z.string().max(500).nullable().optional(),
      })
    )
    .min(1, "Select at least one photo or video")
    .max(20),
});

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody(req);
    const parsed = createHighlightSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid highlight payload" },
        { status: 400 }
      );
    }

    const { title, items } = parsed.data;
    const coverUrl = parsed.data.coverUrl || items[0].mediaUrl;

    const created = await prisma.highlight.create({
      data: {
        userId,
        title,
        coverUrl,
        items: {
          create: items.map((item, idx) => ({
            mediaUrl: item.mediaUrl,
            mediaType: item.mediaType,
            caption: item.caption || null,
            orderIndex: idx,
          })),
        },
      },
      include: {
        items: { orderBy: { orderIndex: "asc" } },
      },
    });

    const highlight: HighlightDTO = {
      id: created.id,
      userId: created.userId,
      title: created.title,
      coverUrl: created.coverUrl,
      createdAt: created.createdAt.toISOString(),
      items: created.items.map((it) => ({
        id: it.id,
        mediaUrl: it.mediaUrl,
        mediaType: it.mediaType,
        caption: it.caption,
        orderIndex: it.orderIndex,
        createdAt: it.createdAt.toISOString(),
      })),
    };

    return NextResponse.json({ highlight }, { status: 201 });
  } catch (err) {
    return handlePrismaRouteError(err, "POST /api/highlights");
  }
}
