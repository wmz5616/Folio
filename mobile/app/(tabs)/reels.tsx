import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
  type ViewToken,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Video, ResizeMode } from "expo-av";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { getLocalCache, setLocalCache } from "@/lib/cache";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface ReelMedia {
  id?: string;
  mediaUrl: string;
  thumbnailUrl?: string | null;
  mediaType?: "IMAGE" | "VIDEO";
  durationSec?: number | null;
}

interface ReelItem {
  id: string;
  _loopKey?: string;
  caption: string | null;
  likeCount: number;
  commentCount: number;
  repostCount?: number;
  shareCount?: number;
  isLiked: boolean;
  isReposted?: boolean;
  isBookmarked: boolean;
  author: {
    id: string;
    username: string;
    avatarUrl: string;
    isFollowing?: boolean;
    isRequested?: boolean;
  };
  media: ReelMedia[];
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|mkv)(\?|$)/i;

function isVideoMedia(m?: ReelMedia): boolean {
  if (!m) return false;
  return m.mediaType === "VIDEO" || VIDEO_EXT_RE.test(m.mediaUrl || "");
}

function formatDuration(sec?: number | null): string | null {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return null;
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
}

export default function ReelsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();

  const [reels, setReels] = useState<ReelItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});

  const basePoolRef = useRef<ReelItem[]>([]);
  const cycleRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const heartScale = useRef(new Animated.Value(0.3)).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 65 }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.find((v) => v.isViewable && typeof v.index === "number");
      if (first && typeof first.index === "number") {
        setActiveIndex(first.index);
      }
    }
  ).current;

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const hydrateReels = (list: ReelItem[]) =>
    list.map((r) => ({
      ...r,
      media: Array.isArray(r.media) ? r.media : [],
      author: {
        ...r.author,
        isFollowing: Boolean(r.author?.isFollowing),
        isRequested: Boolean(r.author?.isRequested),
      },
    }));

  const loadReels = useCallback(async (isRefresh = false, cursor?: string | null) => {
    if (cursor) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else if (isRefresh) {
      setRefreshing(true);
    }

    try {
      const qs = new URLSearchParams({ limit: "10" });
      if (cursor) qs.set("cursor", cursor);
      const { ok, data } = await apiFetch<{
        reels?: ReelItem[];
        nextCursor?: string | null;
      }>(`/api/reels?${qs.toString()}`);
      if (ok && Array.isArray(data.reels)) {
        const hydrated = hydrateReels(data.reels);
        if (cursor) {
          setReels((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const fresh = hydrated.filter((x) => !seen.has(x.id));
            basePoolRef.current = [...basePoolRef.current, ...fresh];
            return [...prev, ...fresh.map((r) => ({ ...r, _loopKey: `${r.id}::c0` }))];
          });
        } else {
          cycleRef.current = 0;
          basePoolRef.current = hydrated;
          setReels(hydrated.map((r) => ({ ...r, _loopKey: `${r.id}::c0` })));
          void setLocalCache("reels", hydrated);
          if (isRefresh) setFailedCovers({});
        }
        setNextCursor(data.nextCursor ?? null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    getLocalCache<ReelItem[]>("reels").then((cached) => {
      if (mounted && cached && cached.length > 0) {
        setReels(cached);
        setLoading(false);
      }
      void loadReels(false, null);
    });
    return () => {
      mounted = false;
    };
  }, [loadReels]);

  const toggleLike = async (id: string, forceLike = false, skipHaptic = false) => {
    if (!skipHaptic) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setReels((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (forceLike && r.isLiked) return r;
        return {
          ...r,
          isLiked: !r.isLiked,
          likeCount: Math.max(0, r.likeCount + (r.isLiked ? -1 : 1)),
        };
      })
    );
    await apiFetch(`/api/posts/${id}/like`, { method: "POST" });
  };

  const toggleRepost = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setReels((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextReposted = !r.isReposted;
        return {
          ...r,
          isReposted: nextReposted,
          repostCount: Math.max(0, (r.repostCount ?? 0) + (nextReposted ? 1 : -1)),
        };
      })
    );
    const { ok, data } = await apiFetch<{ isReposted?: boolean; repostCount?: number }>(
      `/api/posts/${id}/repost`,
      { method: "POST" }
    );
    if (ok && typeof data.isReposted === "boolean") {
      setReels((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                isReposted: data.isReposted,
                repostCount: Number(data.repostCount ?? 0),
              }
            : r
        )
      );
    }
  };

  const toggleBookmark = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setReels((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isBookmarked: !r.isBookmarked } : r))
    );
    await apiFetch(`/api/posts/${id}/bookmark`, { method: "POST" });
  };

  const toggleFollow = async (
    authorId: string,
    username: string,
    prevFollowing: boolean,
    prevRequested: boolean
  ) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setReels((prev) =>
      prev.map((r) =>
        r.author.id === authorId
          ? {
              ...r,
              author: {
                ...r.author,
                isFollowing: prevFollowing || prevRequested ? false : true,
                isRequested: false,
              },
            }
          : r
      )
    );
    const { ok, data } = await apiFetch<{ isFollowing?: boolean; isRequested?: boolean }>(
      `/api/users/${encodeURIComponent(username)}/follow`,
      { method: "POST" }
    );
    if (ok && typeof data.isFollowing === "boolean") {
      setReels((prev) =>
        prev.map((r) =>
          r.author.id === authorId
            ? {
                ...r,
                author: {
                  ...r.author,
                  isFollowing: data.isFollowing,
                  isRequested: Boolean(data.isRequested),
                },
              }
            : r
        )
      );
    } else if (!ok) {
      setReels((prev) =>
        prev.map((r) =>
          r.author.id === authorId
            ? {
                ...r,
                author: {
                  ...r.author,
                  isFollowing: prevFollowing,
                  isRequested: prevRequested,
                },
              }
            : r
        )
      );
    }
  };

  const handleTap = (id: string, isVideo: boolean) => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      heartScale.setValue(0.3);
      heartOpacity.setValue(1);
      Animated.sequence([
        Animated.spring(heartScale, { toValue: 1.15, useNativeDriver: true, friction: 4 }),
        Animated.timing(heartOpacity, {
          toValue: 0,
          duration: 360,
          delay: 180,
          useNativeDriver: true,
        }),
      ]).start();
      toggleLike(id, true, true);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    if (isVideo) {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        setPausedMap((prev) => ({ ...prev, [id]: !prev[id] }));
      }, 280);
    }
  };

  if (loading) {
    return (
      <View
        style={[
          styles.empty,
          { backgroundColor: "#000000", paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (reels.length === 0) {
    return (
      <View
        style={[
          styles.empty,
          { backgroundColor: "#000000", paddingTop: insets.top, paddingBottom: insets.bottom + 84 },
        ]}
      >
        <Ionicons name="film-outline" size={44} color="#a8a8a8" />
        <Text style={[styles.emptyText, { color: "#a8a8a8" }]}>{t.noPosts}</Text>
      </View>
    );
  }

  const bottomInfoOffset = Math.max(104, insets.bottom + 88);
  const rightBarOffset = Math.max(132, insets.bottom + 116);

  return (
    <FlatList
      style={[styles.list, { backgroundColor: "#000000" }]}
      data={reels}
      pagingEnabled
      snapToInterval={H}
      snapToAlignment="start"
      decelerationRate="fast"
      disableIntervalMomentum
      showsVerticalScrollIndicator={false}
      keyExtractor={(r) => r._loopKey || r.id}
      getItemLayout={(_data, index) => ({
        length: H,
        offset: H * index,
        index,
      })}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadReels(true, null)}
          tintColor="#ffffff"
          colors={["#ffffff"]}
          progressBackgroundColor="#161b22"
        />
      }
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={viewabilityConfig}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (nextCursor && !loadingMoreRef.current) {
          void loadReels(false, nextCursor);
        } else if (basePoolRef.current.length > 0 && reels.length < 120) {
          cycleRef.current += 1;
          const cycle = cycleRef.current;
          const pool = basePoolRef.current;
          const rotated = pool.map((_, i) => {
            const src = pool[(i + cycle) % pool.length];
            return { ...src, _loopKey: `${src.id}::c${cycle}` };
          });
          setReels((prev) => [...prev, ...rotated]);
        }
      }}
      ListFooterComponent={
        loadingMore ? (
          <View style={{ paddingVertical: 20, alignItems: "center" }}>
            <ActivityIndicator size="small" color="#ffffff" />
          </View>
        ) : null
      }
      renderItem={({ item, index }) => {
        const primaryMedia = item.media[0];
        const isVideo = isVideoMedia(primaryMedia);
        const videoUrl = resolveMediaUrl(primaryMedia?.mediaUrl);
        const thumbUrl = resolveMediaUrl(primaryMedia?.thumbnailUrl);
        const coverUri = isVideo ? thumbUrl : thumbUrl || videoUrl;
        const canRenderCover = Boolean(coverUri && !failedCovers[item.id]);
        const durationLabel = formatDuration(primaryMedia?.durationSec);
        const isPaused = Boolean(pausedMap[item.id]);
        const shouldPlay = isVideo && index === activeIndex && !isPaused;

        const avatarUri = resolveMediaUrl(item.author?.avatarUrl);
        const isSelf = Boolean(user && user.id === item.author?.id);
        const isFollowing = Boolean(item.author?.isFollowing);
        const isRequested = Boolean(item.author?.isRequested);
        const followLabel = isFollowing
          ? t.following
          : isRequested
          ? t.requested
          : t.follow;

        return (
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => handleTap(item.id, isVideo)}
            style={[styles.reel, { width: W, height: H, backgroundColor: "#000000" }]}
          >
            {isVideo && videoUrl ? (
              <Video
                source={{ uri: videoUrl }}
                posterSource={thumbUrl ? { uri: thumbUrl } : undefined}
                usePoster={Boolean(thumbUrl)}
                style={styles.cover}
                resizeMode={ResizeMode.COVER}
                isLooping
                isMuted={muted}
                shouldPlay={shouldPlay}
                progressUpdateIntervalMillis={250}
                onPlaybackStatusUpdate={(status) => {
                  if (
                    status.isLoaded &&
                    typeof status.durationMillis === "number" &&
                    status.durationMillis > 0
                  ) {
                    const ratio = Math.min(
                      1,
                      Math.max(0, status.positionMillis / status.durationMillis)
                    );
                    setProgressMap((prev) => {
                      const prevVal = prev[item.id] ?? 0;
                      if (Math.abs(prevVal - ratio) < 0.015) return prev;
                      return { ...prev, [item.id]: ratio };
                    });
                  }
                }}
              />
            ) : canRenderCover ? (
              <Image
                source={{ uri: coverUri }}
                style={styles.cover}
                resizeMode="cover"
                onError={() =>
                  setFailedCovers((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                }
              />
            ) : (
              <View style={styles.videoFallbackBg}>
                <Ionicons
                  name={isVideo ? "videocam-outline" : "image-outline"}
                  size={56}
                  color="rgba(255,255,255,0.35)"
                />
              </View>
            )}

            {/* Top bar respecting Android/iOS status bar inset */}
            <View
              pointerEvents="box-none"
              style={[styles.topHeader, { top: insets.top + 12 }]}
            >
              <Text style={styles.reelsHeaderTitle}>{t.reels}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {isVideo ? (
                  <View style={styles.videoTag}>
                    <Ionicons name="videocam" size={13} color="#ffffff" />
                    <Text style={styles.videoTagText}>
                      {durationLabel || t.videoReel}
                    </Text>
                  </View>
                ) : null}
                {isVideo ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setMuted((m) => !m)}
                    style={styles.muteBtn}
                  >
                    <Ionicons
                      name={muted ? "volume-mute" : "volume-high"}
                      size={16}
                      color="#ffffff"
                    />
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push("/(tabs)/create?mode=reels")}
                  style={styles.muteBtn}
                >
                  <Ionicons name="camera-outline" size={18} color="#ffffff" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Centered pause indicator when user taps to pause native video */}
            {isVideo && isPaused ? (
              <View pointerEvents="none" style={styles.videoCenterWrap}>
                <View style={styles.pauseCircle}>
                  <Ionicons name="play" size={32} color="#ffffff" />
                </View>
              </View>
            ) : null}

            <Animated.View
              pointerEvents="none"
              style={[
                styles.heartBurst,
                { opacity: heartOpacity, transform: [{ scale: heartScale }] },
              ]}
            >
              <Ionicons name="heart" size={96} color="#ffffff" />
            </Animated.View>

            <View style={[styles.rightBar, { bottom: rightBarOffset }]}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => toggleLike(item.id)}>
                <Ionicons
                  name={item.isLiked ? "heart" : "heart-outline"}
                  size={30}
                  color={item.isLiked ? theme.danger : "#ffffff"}
                />
                <Text style={styles.countText}>{item.likeCount}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => router.push(`/post/${item.id}`)}
              >
                <Ionicons name="chatbubble-outline" size={28} color="#ffffff" />
                <Text style={styles.countText}>{item.commentCount}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => toggleRepost(item.id)}>
                <Ionicons
                  name="repeat"
                  size={29}
                  color={item.isReposted ? "#00ba7c" : "#ffffff"}
                />
                <Text
                  style={[
                    styles.countText,
                    item.isReposted ? { color: "#00ba7c" } : null,
                  ]}
                >
                  {item.repostCount ?? 0}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => toggleBookmark(item.id)}>
                <Ionicons
                  name={item.isBookmarked ? "bookmark" : "bookmark-outline"}
                  size={27}
                  color={item.isBookmarked ? theme.primary : "#ffffff"}
                />
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => router.push("/messages")}>
                <Ionicons name="paper-plane-outline" size={27} color="#ffffff" />
                <Text style={styles.countText}>{item.shareCount ?? 0}</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.bottomInfo, { bottom: bottomInfoOffset }]}>
              <View style={styles.authorRow}>
                <TouchableOpacity
                  style={styles.authorTap}
                  onPress={() =>
                    router.push(`/user/${encodeURIComponent(item.author.username)}`)
                  }
                >
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: "#262626" }]} />
                  )}
                  <Text style={styles.author} numberOfLines={1}>
                    @{item.author.username}
                  </Text>
                </TouchableOpacity>

                {!isSelf && (
                  <TouchableOpacity
                    style={[
                      styles.followBtn,
                      isFollowing || isRequested
                        ? {
                            backgroundColor: "rgba(255,255,255,0.2)",
                            borderColor: "rgba(255,255,255,0.65)",
                          }
                        : {
                            backgroundColor: theme.primaryButton,
                            borderColor: theme.primaryButton,
                          },
                    ]}
                    onPress={() =>
                      toggleFollow(
                        item.author.id,
                        item.author.username,
                        isFollowing,
                        isRequested
                      )
                    }
                  >
                    <Text style={styles.followBtnText}>{followLabel}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {item.caption ? (
                <Text style={styles.caption} numberOfLines={2}>
                  {item.caption}
                </Text>
              ) : null}
            </View>

            {/* Bottom Video Playback Progress Bar */}
            {isVideo ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: Math.max(82, insets.bottom + 68),
                  height: 2.5,
                  backgroundColor: "rgba(255,255,255,0.28)",
                }}
              >
                <View
                  style={{
                    height: "100%",
                    width: `${Math.round((progressMap[item.id] ?? 0) * 100)}%`,
                    backgroundColor: "#ffffff",
                  }}
                />
              </View>
            ) : null}
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  empty: { flex: 1, justifyContent: "center", alignItems: "center", gap: 10 },
  emptyText: { fontSize: 15 },
  reel: { position: "relative" },
  cover: { width: "100%", height: "100%" },
  videoFallbackBg: {
    flex: 1,
    backgroundColor: "#11161d",
    justifyContent: "center",
    alignItems: "center",
  },
  topHeader: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reelsHeaderTitle: {
    color: "#ffffff",
    fontSize: 21,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  videoTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  videoTagText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  muteBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.48)",
    justifyContent: "center",
    alignItems: "center",
  },
  pauseCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(0,0,0,0.52)",
    justifyContent: "center",
    alignItems: "center",
    paddingLeft: 4,
  },
  videoCenterWrap: {
    position: "absolute",
    inset: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  playPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.58)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  playPillText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  heartBurst: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  rightBar: {
    position: "absolute",
    right: 12,
    alignItems: "center",
    gap: 18,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.32)",
  },
  iconBtn: { alignItems: "center", gap: 4 },
  countText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  bottomInfo: {
    position: "absolute",
    left: 14,
    right: 78,
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.32)",
  },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  authorTap: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
  },
  author: { color: "#ffffff", fontSize: 15, fontWeight: "700", flexShrink: 1 },
  followBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  followBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  caption: { color: "#ffffff", fontSize: 14, lineHeight: 19 },
});
