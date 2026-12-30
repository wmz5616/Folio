import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";
import type { UserSettingsData } from "@/types/instagram";

const DEFAULT_COLLECTION = "All Posts";

const createCollectionSchema = z.object({
  name: z.string().trim().min(1, "Collection name is required").max(60),
  postId: z.string().min(1).max(64).optional(),
});

const renameCollectionSchema = z.object({
  oldName: z.string().trim().min(1).max(60),
  newName: z.string().trim().min(1).max(60),
});

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [user, bookmarks] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { settingsJson: true },
      }),
      prisma.bookmark.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        include: {
          post: {
            select: {
              id: true,
              media: {
                take: 1,
                orderBy: { orderIndex: "asc" },
                select: { mediaUrl: true, thumbnailUrl: true },
              },
            },
          },
        },
      }),
    ]);

    const settings = ((user?.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const savedNames = Array.isArray(settings.savedCollectionNames)
      ? (settings.savedCollectionNames as unknown[]).filter(
          (n): n is string => typeof n === "string" && n.trim().length > 0 && n !== DEFAULT_COLLECTION
        )
      : [];

    const groupMap = new Map<
      string,
      { name: string; count: number; covers: string[]; postIds: string[]; isDefault: boolean }
    >();

    // Always include "All Posts" covering every bookmark
    const allCovers: string[] = [];
    const allPostIds: string[] = [];
    for (const b of bookmarks) {
      allPostIds.push(b.postId);
      const cover = b.post.media[0]?.thumbnailUrl || b.post.media[0]?.mediaUrl;
      if (cover && allCovers.length < 4) allCovers.push(cover);
    }
    groupMap.set(DEFAULT_COLLECTION, {
      name: DEFAULT_COLLECTION,
      count: bookmarks.length,
      covers: allCovers,
      postIds: allPostIds,
      isDefault: true,
    });

    for (const name of savedNames) {
      if (!groupMap.has(name)) {
        groupMap.set(name, {
          name,
          count: 0,
          covers: [],
          postIds: [],
          isDefault: false,
        });
      }
    }

    for (const b of bookmarks) {
      const colName = (b.collectionName || DEFAULT_COLLECTION).trim() || DEFAULT_COLLECTION;
      if (colName === DEFAULT_COLLECTION) continue;
      const group = groupMap.get(colName) ?? {
        name: colName,
        count: 0,
        covers: [],
        postIds: [],
        isDefault: false,
      };
      group.count += 1;
      group.postIds.push(b.postId);
      const cover = b.post.media[0]?.thumbnailUrl || b.post.media[0]?.mediaUrl;
      if (cover && group.covers.length < 4) group.covers.push(cover);
      groupMap.set(colName, group);
    }

    return NextResponse.json({
      collections: Array.from(groupMap.values()),
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load collections");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await readJsonBody(req);
    const parsed = createCollectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid collection name" },
        { status: 400 }
      );
    }

    const name = parsed.data.name;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { settingsJson: true },
    });
    const settings = ((user?.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const existingNames = Array.isArray(settings.savedCollectionNames)
      ? (settings.savedCollectionNames as unknown[]).filter(
          (n): n is string => typeof n === "string" && n.trim().length > 0
        )
      : [];
    const nextNames = Array.from(new Set([...existingNames, name])).slice(0, 50);

    await prisma.user.update({
      where: { id: userId },
      data: {
        settingsJson: {
          ...settings,
          savedCollectionNames: nextNames,
        } as never,
      },
    });

    if (parsed.data.postId) {
      await prisma.bookmark.upsert({
        where: { userId_postId: { userId, postId: parsed.data.postId } },
        update: { collectionName: name },
        create: { userId, postId: parsed.data.postId, collectionName: name },
      });
    }

    return NextResponse.json({ ok: true, name }, { status: 201 });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to create collection");
  }
}

export async function PATCH(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await readJsonBody(req);
    const parsed = renameCollectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }
    const { oldName, newName } = parsed.data;
    if (oldName === DEFAULT_COLLECTION) {
      return NextResponse.json({ error: "Cannot rename default collection" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { settingsJson: true },
    });
    const settings = ((user?.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const existingNames = Array.isArray(settings.savedCollectionNames)
      ? (settings.savedCollectionNames as unknown[]).filter(
          (n): n is string => typeof n === "string"
        )
      : [];
    const nextNames = Array.from(
      new Set(existingNames.map((n) => (n === oldName ? newName : n)).concat(newName))
    ).slice(0, 50);

    await Promise.all([
      prisma.bookmark.updateMany({
        where: { userId, collectionName: oldName },
        data: { collectionName: newName },
      }),
      prisma.user.update({
        where: { id: userId },
        data: {
          settingsJson: {
            ...settings,
            savedCollectionNames: nextNames,
          } as never,
        },
      }),
    ]);

    return NextResponse.json({ ok: true, name: newName });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to rename collection");
  }
}

export async function DELETE(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const name = (searchParams.get("name") || "").trim();
    if (!name || name === DEFAULT_COLLECTION) {
      return NextResponse.json({ error: "Cannot delete default collection" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { settingsJson: true },
    });
    const settings = ((user?.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const existingNames = Array.isArray(settings.savedCollectionNames)
      ? (settings.savedCollectionNames as unknown[]).filter(
          (n): n is string => typeof n === "string" && n !== name
        )
      : [];

    await Promise.all([
      prisma.bookmark.updateMany({
        where: { userId, collectionName: name },
        data: { collectionName: DEFAULT_COLLECTION },
      }),
      prisma.user.update({
        where: { id: userId },
        data: {
          settingsJson: {
            ...settings,
            savedCollectionNames: existingNames,
          } as never,
        },
      }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to delete collection");
  }
}
