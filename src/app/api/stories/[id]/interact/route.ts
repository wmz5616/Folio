import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";
import type { StoryQuestionAnswer } from "@/types/instagram";

interface RawStoryInteractions {
  polls?: Record<string, { votes?: Record<string, "A" | "B"> }>;
  questions?: Record<string, { answers?: StoryQuestionAnswer[] }>;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: storyId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody<{
      stickerId?: string;
      kind?: "poll" | "question";
      choice?: "A" | "B";
      answer?: string;
    }>(req);

    const stickerId = typeof body?.stickerId === "string" ? body.stickerId.trim() : "";
    const kind = body?.kind;
    if (!stickerId || (kind !== "poll" && kind !== "question")) {
      return NextResponse.json({ error: "Invalid interaction payload" }, { status: 400 });
    }

    const [story, actor] = await Promise.all([
      prisma.story.findUnique({
        where: { id: storyId },
        select: { id: true, authorId: true, expiresAt: true, interactionsJson: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, avatarUrl: true },
      }),
    ]);

    if (!story || story.expiresAt <= new Date() || !actor) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }

    const current: RawStoryInteractions =
      story.interactionsJson &&
      typeof story.interactionsJson === "object" &&
      !Array.isArray(story.interactionsJson)
        ? structuredClone(story.interactionsJson as RawStoryInteractions)
        : {};

    if (kind === "poll") {
      const choice = body?.choice;
      if (choice !== "A" && choice !== "B") {
        return NextResponse.json({ error: "Invalid poll choice" }, { status: 400 });
      }
      if (!current.polls) current.polls = {};
      if (!current.polls[stickerId]) current.polls[stickerId] = { votes: {} };
      if (!current.polls[stickerId].votes) current.polls[stickerId].votes = {};
      current.polls[stickerId].votes![userId] = choice;

      await prisma.story.update({
        where: { id: storyId },
        data: { interactionsJson: current as Prisma.InputJsonValue },
      });

      const votes = current.polls[stickerId].votes!;
      let countA = 0;
      let countB = 0;
      for (const v of Object.values(votes)) {
        if (v === "A") countA += 1;
        else if (v === "B") countB += 1;
      }

      return NextResponse.json({
        stickerId,
        poll: { countA, countB, myVote: choice },
      });
    }

    // Question sticker response
    const answerText = typeof body?.answer === "string" ? body.answer.trim().slice(0, 200) : "";
    if (!answerText) {
      return NextResponse.json({ error: "Answer cannot be empty" }, { status: 400 });
    }

    if (!current.questions) current.questions = {};
    if (!current.questions[stickerId]) current.questions[stickerId] = { answers: [] };
    const existingAnswers = Array.isArray(current.questions[stickerId].answers)
      ? current.questions[stickerId].answers!
      : [];

    const newAnswer: StoryQuestionAnswer = {
      id: `ans_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: actor.id,
      username: actor.username,
      avatarUrl: actor.avatarUrl,
      text: answerText,
      createdAt: new Date().toISOString(),
    };

    const nextAnswers = [newAnswer, ...existingAnswers].slice(0, 100);
    current.questions[stickerId].answers = nextAnswers;

    await prisma.story.update({
      where: { id: storyId },
      data: { interactionsJson: current as Prisma.InputJsonValue },
    });

    return NextResponse.json({
      stickerId,
      question: {
        answerCount: nextAnswers.length,
        myAnswer: answerText,
        ...(story.authorId === userId ? { answers: nextAnswers } : {}),
      },
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to save story interaction");
  }
}
