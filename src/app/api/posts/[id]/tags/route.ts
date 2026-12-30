import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

interface PostTagDelegate {
  findMany: (args: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
  findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  update: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  delete: (args: Record<string, unknown>) => Promise<unknown>;
  deleteMany: (args: Record<string, unknown>) => Promise<unknown>;
}

const patchTagSchema = z.object({
  action: z.enum(["approve", "reject"]),
  role: z.enum(["TAG", "COLLABORATOR"]).optional().default("TAG"),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: postId } = await context.params;
    const currentUserId = await getCurrentUserId();
    const postTag = (prisma as unknown as { postTag?: PostTagDelegate }).postTag;
    if (!postTag) {
      return NextResponse.json({ tags: [] });
    }

    const rows = await postTag.findMany({
      where: {
        postId,
        OR: currentUserId
          ? [{ status: "APPROVED" }, { userId: currentUserId }]
          : [{ status: "APPROVED" }],
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
            isVerified: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ tags: rows });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to fetch post tags");
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id: postId } = await context.params;
    const body = await readJsonBody(req);
    const parsed = patchTagSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const postTag = (prisma as unknown as { postTag?: PostTagDelegate }).postTag;
    if (!postTag) {
      return NextResponse.json(
        { error: "Tag service unavailable, please restart server" },
        { status: 503 }
      );
    }

    const existing = await postTag.findUnique({
      where: {
        postId_userId_role: {
          postId,
          userId,
          role: parsed.data.role,
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Tag request not found" }, { status: 404 });
    }

    const nextStatus = parsed.data.action === "approve" ? "APPROVED" : "REJECTED";
    const updated = await postTag.update({
      where: { id: existing.id },
      data: { status: nextStatus },
    });

    return NextResponse.json({ tag: updated, status: nextStatus });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to update tag status");
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id: postId } = await context.params;
    const { searchParams } = new URL(req.url);
    const targetUserId = searchParams.get("userId") || userId;
    const role = searchParams.get("role") === "COLLABORATOR" ? "COLLABORATOR" : "TAG";

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { authorId: true },
    });
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (targetUserId !== userId && post.authorId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const postTag = (prisma as unknown as { postTag?: PostTagDelegate }).postTag;
    if (!postTag) {
      return NextResponse.json({ ok: true });
    }
    await postTag.deleteMany({
      where: { postId, userId: targetUserId, role },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to remove tag");
  }
}
