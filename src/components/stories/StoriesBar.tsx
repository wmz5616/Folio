"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import { UserAvatar } from "@/components/common/UserAvatar";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons/InstagramIcons";
import { StoryViewer } from "./StoryViewer";
import { LiveViewerModal, type LiveRoomSummary } from "@/components/live/LiveViewerModal";
import type { StoryGroupDTO } from "@/types/instagram";

export function StoriesBar() {
  const router = useRouter();
  const { user, openCreateModal, storyVersion, t } = useApp();
  const [groups, setGroups] = useState<StoryGroupDTO[]>([]);
  const [liveRooms, setLiveRooms] = useState<LiveRoomSummary[]>([]);
  const [activeLiveRoom, setActiveLiveRoom] = useState<LiveRoomSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const loadStories = useCallback(async () => {
    try {
      const [storyRes, liveRes] = await Promise.all([
        fetch("/api/stories", { cache: "no-store" }),
        fetch("/api/live", { cache: "no-store" }),
      ]);
      if (storyRes.ok) {
        const data = await storyRes.json();
        setGroups(data.groups || []);
      }
      if (liveRes.ok) {
        const lData = await liveRes.json();
        setLiveRooms(lData.rooms || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories, storyVersion]);

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateScrollButtons();
  }, [groups, updateScrollButtons]);

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const openStoryGroup = (idx: number) => {
    triggerHaptic(8);
    if (!user) {
      router.push("/login");
      return;
    }
    setViewerIndex(idx);
  };

  const myStoryGroupIdx = user
    ? groups.findIndex((g) => g.user.id === user.id)
    : -1;

  if (loading) {
    return (
      <div className="flex gap-[14px] py-2 w-full max-w-[630px] overflow-hidden mb-5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex flex-col items-center gap-2 w-[90px] shrink-0">
            <div className="w-[87px] h-[87px] rounded-full ig-skeleton" />
            <div className="w-14 h-3 rounded ig-skeleton" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="relative w-full max-w-[630px] mb-2 md:mb-5">
      <div
        ref={scrollRef}
        onScroll={updateScrollButtons}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.currentTarget.scrollLeft += e.deltaY;
          }
        }}
        className="flex items-start gap-[10px] md:gap-[14px] overflow-x-auto no-scrollbar py-1 px-2 md:px-0.5"
      >
        {user && myStoryGroupIdx === -1 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openCreateModal("story");
            }}
            className="flex flex-col items-center gap-1.5 w-[90px] shrink-0 group active:scale-95 transition-transform"
          >
            <div className="relative p-[6px]">
              <UserAvatar src={user.avatarUrl} alt={user.username} size={74} />
              <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)] text-base font-bold flex items-center justify-center border-2 border-[var(--ig-primary-bg)]">
                +
              </span>
            </div>
            <span className="text-[13px] leading-[18px] text-[var(--ig-secondary-text)] truncate w-full text-center">
              {t.stories.yourStory}
            </span>
          </button>
        )}

        {liveRooms.map((room) => (
          <button
            key={room.id}
            type="button"
            onClick={() => {
              triggerHaptic(8);
              if (!user) {
                router.push("/login");
                return;
              }
              setActiveLiveRoom(room);
            }}
            className="flex flex-col items-center gap-1.5 w-[90px] shrink-0 active:scale-95 transition-transform"
          >
            <div className="relative p-[3px] rounded-full bg-gradient-to-tr from-[#feda75] via-[#FF0169] to-[#D300C5]">
              <div className="p-[2px] rounded-full bg-[var(--ig-primary-bg)]">
                <UserAvatar src={room.host.avatarUrl} alt={room.host.username} size={74} />
              </div>
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-[1px] rounded bg-[#FF0169] text-white text-[10px] font-extrabold tracking-wider border-2 border-[var(--ig-primary-bg)]">
                LIVE
              </span>
            </div>
            <span className="text-[13px] leading-[18px] text-[var(--ig-primary-text)] font-medium truncate w-full text-center">
              {room.host.username}
            </span>
          </button>
        ))}

        {groups.map((group, idx) => {
          const isMe = user?.id === group.user.id;
          return (
            <div
              key={group.user.id}
              className="flex flex-col items-center gap-1.5 w-[90px] shrink-0 relative"
            >
              <div className="relative">
                <UserAvatar
                  src={group.user.avatarUrl}
                  alt={group.user.username}
                  size={74}
                  hasStory
                  hasUnreadStory={group.hasUnread}
                  className="active:scale-95 transition-transform"
                  onClick={() => openStoryGroup(idx)}
                />
                {isMe && (
                  <button
                    type="button"
                    title={t.stories.addNewStory}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(8);
                      openCreateModal("story");
                    }}
                    className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)] text-sm font-bold flex items-center justify-center border-2 border-[var(--ig-primary-bg)] hover:scale-110 active:scale-95 transition-transform"
                  >
                    +
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => openStoryGroup(idx)}
                className={`text-[13px] leading-[18px] truncate w-full text-center ${
                  group.hasUnread
                    ? "text-[var(--ig-primary-text)]"
                    : "text-[var(--ig-secondary-text)]"
                }`}
              >
                {isMe ? t.stories.yourStory : group.user.username}
              </button>
            </div>
          );
        })}
      </div>

      {canLeft && (
        <button
          type="button"
          onClick={() => scrollBy(-320)}
          className="hidden sm:flex absolute left-3 top-[36px] w-7 h-7 rounded-full bg-white text-black shadow-md items-center justify-center hover:scale-105 transition-transform z-10"
        >
          <ChevronLeftIcon size={16} />
        </button>
      )}
      {canRight && (
        <button
          type="button"
          onClick={() => scrollBy(320)}
          className="hidden sm:flex absolute right-3 top-[36px] w-7 h-7 rounded-full bg-white text-black shadow-md items-center justify-center hover:scale-105 transition-transform z-10"
        >
          <ChevronRightIcon size={16} />
        </button>
      )}

      {viewerIndex !== null && (
        <StoryViewer
          groups={groups}
          initialGroupIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onStoryUpdated={loadStories}
        />
      )}

      {activeLiveRoom && (
        <LiveViewerModal
          room={activeLiveRoom}
          onClose={() => {
            setActiveLiveRoom(null);
            void loadStories();
          }}
        />
      )}
    </div>
  );
}
