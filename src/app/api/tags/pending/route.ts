import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError } from "@/lib/security";

interface PostTagDelegate {
  findMany: (args: Record<string, unknown>) => Promise<
    Array<{
      id: string;
      postId: string;
      role: "TAG" | "COLLABORATOR";
      status: string;
      createdAt: Date;
      post: {
        id: string;
        caption: string | null;
        author: {
          id: string;
          username: string;
          fullName: string;
          avatarUrl: string;
          isVerified: boolean;
        };
        media: Array<{
          mediaUrl: string;
          thumbnailUrl: string | null;
          mediaType: string;
        }>;
      };
    }>
  >;
}

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const postTag = (prisma as unknown as { postTag?: PostTagDelegate }).postTag;
    if (!postTag) {
      return NextResponse.json({ pending: [] });
    }

    const rows = await postTag.findMany({
      where: {
        userId,
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        post: {
          select: {
            id: true,
            caption: true,
            author: {
              select: {
                id: true,
                username: true,
                fullName: true,
                avatarUrl: true,
                isVerified: true,
              },
            },
            media: {
              take: 1,
              orderBy: { orderIndex: "asc" },
              select: {
                mediaUrl: true,
                thumbnailUrl: true,
                mediaType: true,
              },
            },
          },
        },
      },
    });

    const pending = rows.map((r) => ({
      id: r.id,
      postId: r.postId,
      role: r.role,
      createdAt: r.createdAt.toISOString(),
      author: r.post.author,
      caption: r.post.caption,
      thumbnailUrl:
        r.post.media[0]?.thumbnailUrl || r.post.media[0]?.mediaUrl || null,
    }));

    return NextResponse.json({ pending });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to fetch pending tags");
  }
}
