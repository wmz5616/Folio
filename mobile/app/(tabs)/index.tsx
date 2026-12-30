import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ScrollView,
  Animated,
  ActivityIndicator,
  Modal,
  Pressable,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  type ViewToken,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image as ExpoImage } from "expo-image";
import { Video, ResizeMode } from "expo-av";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path, Circle, Rect, Line } from "react-native-svg";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { getLocalCache, setLocalCache } from "@/lib/cache";
import { formatRelativeTime } from "@/lib/i18n";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { SharePostSheet } from "@/components/SharePostSheet";
import {
  InstagramWordmark,
  ReelsIcon,
  CreateIcon,
  PlusIcon,
  HeartIcon,
  CommentIcon,
  ShareIcon,
  BookmarkIcon,
  EllipsisIcon,
  VerifiedBadgeIcon,
  VolumeIcon,
  PlayIcon,
} from "@/components/InstagramIcons";

interface PostItem {
  id: string;
  caption: string | null;
  location: string | null;
  aspectRatio?: string | null;
  createdAt?: string;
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
    isVerified?: boolean;
    isFollowing?: boolean;
    isRequested?: boolean;
  };
  media: Array<{
    id: string;
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType: "IMAGE" | "VIDEO";
  }>;
}

function getMediaHeight(screenW: number, aspectRatio?: string | null): number {
  if (aspectRatio === "4:5") return Math.round(screenW * 1.25);
  if (aspectRatio === "9:16") return Math.round(screenW * (16 / 9));
  if (aspectRatio === "16:9") return Math.round(screenW * 0.5625);
  return screenW;
}

function FeedMediaImage({
  uri,
  width,
  height,
}: {
  uri: string;
  width: number;
  height: number;
}) {
  const { theme, locale } = useTheme();
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (failed) {
    return (
      <View
        style={[
          styles.imageFallback,
          { width, height, backgroundColor: theme.secondaryBg },
        ]}
      >
        <Svg width={36} height={36} viewBox="0 0 24 24" fill="none">
          <Rect
            x="3"
            y="4"
            width="18"
            height="16"
            rx="2.5"
            stroke={theme.secondaryText}
            strokeWidth="1.8"
          />
          <Circle cx="8.5" cy="9.5" r="1.5" fill={theme.secondaryText} />
          <Path
            d="M4.5 17.5 10 12l3.5 3.5 2.5-2.5 3.5 4.5"
            stroke={theme.secondaryText}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Text style={[styles.imageFallbackText, { color: theme.secondaryText }]}>
          {locale.startsWith("zh") ? "图片加载失败" : "Couldn't load image"}
        </Text>
        <TouchableOpacity
          style={[styles.retryPill, { borderColor: theme.border, backgroundColor: theme.elevated }]}
          onPress={(e) => {
            e.stopPropagation();
            setFailed(false);
            setRetryKey((k) => k + 1);
          }}
        >
          <Text style={[styles.retryPillText, { color: theme.text }]}>
            {locale.startsWith("zh") ? "点击重试" : "Tap to retry"}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ExpoImage
      key={`${uri}-${retryKey}`}
      source={{ uri }}
      style={{ width, height }}
      contentFit="cover"
      cachePolicy={retryKey > 0 ? "none" : "memory-disk"}
      transition={200}
      onError={() => setFailed(true)}
    />
  );
}

function SmallSvgIcon({
  name,
  size = 20,
  color = "#0c1014",
}: {
  name: "person" | "checkmark" | "grid" | "live" | "chevron-right" | "edit" | "trash" | "profile-circle";
  size?: number;
  color?: string;
}) {
  switch (name) {
    case "person":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="8.5" r="4" stroke={color} strokeWidth="2" />
          <Path
            d="M4.5 20c1.4-3.4 4.1-5 7.5-5s6.1 1.6 7.5 5"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </Svg>
      );
    case "checkmark":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M5 12.5 10 17.5 19 7.5"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "grid":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3" y="3" width="18" height="18" rx="2" stroke={color} strokeWidth="1.9" />
          <Line x1="9" y1="3" x2="9" y2="21" stroke={color} strokeWidth="1.8" />
          <Line x1="15" y1="3" x2="15" y2="21" stroke={color} strokeWidth="1.8" />
          <Line x1="3" y1="9" x2="21" y2="9" stroke={color} strokeWidth="1.8" />
          <Line x1="3" y1="15" x2="21" y2="15" stroke={color} strokeWidth="1.8" />
        </Svg>
      );
    case "live":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="2.2" fill={color} />
          <Path
            d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"
            stroke={color}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </Svg>
      );
    case "chevron-right":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M9 5l7 7-7 7"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "edit":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 20h4l10.5-10.5a2 2 0 0 0-2.8-2.8L5.2 17.2 4 20Z"
            stroke={color}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "trash":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 7h16M9.5 4h5M6.5 7l1 13h9l1-13"
            stroke={color}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "profile-circle":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth="1.9" />
          <Circle cx="12" cy="9.2" r="2.8" stroke={color} strokeWidth="1.8" />
          <Path
            d="M7 18.2c1.2-2.1 3-3.2 5-3.2s3.8 1.1 5 3.2"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </Svg>
      );
  }
}

interface StoryGroup {
  user: { id: string; username: string; avatarUrl: string };
  hasUnread: boolean;
  stories: Array<{ id: string; mediaUrl: string; caption?: string | null }>;
}

const TOKEN_REGEX = /(#[a-zA-Z0-9_\u4e00-\u9fa5]+|@[a-zA-Z0-9._]+)/g;
const PAGE_SIZE = 10;

function FeedSkeletonList() {
  const { theme } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ opacity: pulse }}>
      {[0, 1].map((idx) => (
        <View key={idx} style={[styles.card, { borderBottomColor: theme.border }]}>
          <View style={styles.header}>
            <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
            <View style={{ gap: 6 }}>
              <View
                style={[
                  styles.skeletonLine,
                  { width: 112, height: 12, backgroundColor: theme.secondaryBg },
                ]}
              />
              <View
                style={[
                  styles.skeletonLine,
                  { width: 72, height: 10, backgroundColor: theme.secondaryBg },
                ]}
              />
            </View>
          </View>
          <View style={{ width: screenW, height: screenW, backgroundColor: theme.secondaryBg }} />
          <View style={styles.actions}>
            <View style={styles.leftActions}>
              <View style={[styles.skeletonIcon, { backgroundColor: theme.secondaryBg }]} />
              <View style={[styles.skeletonIcon, { backgroundColor: theme.secondaryBg }]} />
              <View style={[styles.skeletonIcon, { backgroundColor: theme.secondaryBg }]} />
            </View>
            <View style={[styles.skeletonIcon, { backgroundColor: theme.secondaryBg }]} />
          </View>
          <View style={[styles.meta, { gap: 8 }]}>
            <View
              style={[
                styles.skeletonLine,
                { width: 88, height: 12, backgroundColor: theme.secondaryBg },
              ]}
            />
            <View
              style={[
                styles.skeletonLine,
                { width: "80%", height: 12, backgroundColor: theme.secondaryBg },
              ]}
            />
            <View
              style={[
                styles.skeletonLine,
                { width: "54%", height: 12, backgroundColor: theme.secondaryBg },
              ]}
            />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

function RichCaptionTokens({ text }: { text: string }) {
  const router = useRouter();
  const { theme } = useTheme();
  const parts = text.split(TOKEN_REGEX);

  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("#") && part.length > 1) {
          const tag = part.slice(1).toLowerCase();
          return (
            <Text
              key={`tag-${idx}`}
              style={[styles.tokenLink, { color: theme.primary }]}
              onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)}
            >
              {part}
            </Text>
          );
        }
        if (part.startsWith("@") && part.length > 1) {
          const username = part.slice(1);
          return (
            <Text
              key={`mention-${idx}`}
              style={[styles.tokenLink, { color: theme.primary }]}
              onPress={() => router.push(`/user/${encodeURIComponent(username)}`)}
            >
              {part}
            </Text>
          );
        }
        return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
      })}
    </>
  );
}

function FeedPostRow({
  item,
  isVisible,
  currentUserId,
  onToggleLike,
  onToggleRepost,
  onToggleBookmark,
  onToggleFollow,
  onOpenShare,
  onOpenOptions,
}: {
  item: PostItem;
  isVisible: boolean;
  currentUserId?: string;
  onToggleLike: (id: string, forceLike?: boolean) => void;
  onToggleRepost: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onToggleFollow: (username: string) => void;
  onOpenShare: (post: PostItem) => void;
  onOpenOptions: (post: PostItem) => void;
}) {
  const router = useRouter();
  const { theme, t, locale } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [slideIdx, setSlideIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const lastTapRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const mediaList = Array.isArray(item.media) ? item.media : [];

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, []);

  const triggerHeartBurst = () => {
    heartScale.setValue(0.3);
    heartOpacity.setValue(1);
    Animated.sequence([
      Animated.spring(heartScale, { toValue: 1.15, useNativeDriver: true, friction: 4 }),
      Animated.timing(heartOpacity, { toValue: 0, duration: 320, delay: 220, useNativeDriver: true }),
    ]).start();
  };

  const handleMediaPress = (isVideo: boolean) => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      triggerHeartBurst();
      if (!item.isLiked) onToggleLike(item.id, true);
      return;
    }
    lastTapRef.current = now;
    if (isVideo) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        setPaused((prev) => !prev);
        tapTimerRef.current = null;
      }, 260);
    }
  };

  const avatarUri = resolveMediaUrl(item.author.avatarUrl);
  const relTime = formatRelativeTime(item.createdAt, locale);
  const showFollowBtn = Boolean(
    currentUserId && currentUserId !== item.author.id && !item.author.isFollowing
  );
  const activeMedia = mediaList[slideIdx];
  const isCurrentSlideVideo = activeMedia?.mediaType === "VIDEO";
  const mediaHeight = getMediaHeight(screenW, item.aspectRatio);

  return (
    <View style={[styles.card, { borderBottomColor: theme.border }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerAuthor}
          onPress={() => router.push(`/user/${encodeURIComponent(item.author.username)}`)}
        >
          {avatarUri ? (
            <ExpoImage
              source={{ uri: avatarUri }}
              style={styles.avatar}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
            />
          ) : (
            <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
          )}
          <View style={styles.headerTextWrap}>
            <View style={styles.usernameRow}>
              <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                {item.author.username}
              </Text>
              {item.author.isVerified ? <VerifiedBadgeIcon size={14} /> : null}
              {relTime ? (
                <Text style={[styles.timeDot, { color: theme.secondaryText }]}>
                  {" "}
                  · {relTime}
                </Text>
              ) : null}
            </View>
            {item.location ? (
              <Text style={[styles.location, { color: theme.secondaryText }]} numberOfLines={1}>
                {item.location}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>

        <View style={styles.headerRight}>
          {showFollowBtn ? (
            <TouchableOpacity
              style={[
                styles.followPill,
                {
                  backgroundColor: item.author.isRequested
                    ? theme.secondaryBg
                    : "transparent",
                  borderColor: item.author.isRequested ? theme.border : theme.primary,
                },
              ]}
              onPress={() => onToggleFollow(item.author.username)}
            >
              <Text
                style={[
                  styles.followPillText,
                  {
                    color: item.author.isRequested ? theme.secondaryText : theme.primary,
                  },
                ]}
              >
                {item.author.isRequested ? t.requested : t.follow}
              </Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.moreBtn}
            onPress={() => onOpenOptions(item)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={t.moreOptions}
          >
            <EllipsisIcon size={20} color={theme.text} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.mediaWrap}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => {
            if (screenW <= 0) return;
            const idx = Math.round(e.nativeEvent.contentOffset.x / screenW);
            setSlideIdx(idx);
          }}
        >
          {mediaList.map((m, idx) => {
            const isVideo = m.mediaType === "VIDEO";
            const videoUri = resolveMediaUrl(m.mediaUrl);
            const posterUri = resolveMediaUrl(m.thumbnailUrl || m.mediaUrl);
            const shouldPlayVideo = isVideo && isVisible && idx === slideIdx && !paused;

            return (
              <TouchableOpacity
                key={m.id}
                activeOpacity={1}
                onPress={() => handleMediaPress(isVideo)}
              >
                <View style={{ width: screenW, height: mediaHeight, backgroundColor: theme.secondaryBg }}>
                  {isVideo && videoUri ? (
                    <Video
                      source={{ uri: videoUri }}
                      posterSource={posterUri && posterUri !== videoUri ? { uri: posterUri } : undefined}
                      usePoster={Boolean(posterUri && posterUri !== videoUri)}
                      style={{ width: screenW, height: mediaHeight }}
                      resizeMode={ResizeMode.COVER}
                      isLooping
                      isMuted={muted}
                      shouldPlay={shouldPlayVideo}
                    />
                  ) : posterUri ? (
                    <FeedMediaImage uri={posterUri} width={screenW} height={mediaHeight} />
                  ) : null}

                  {isVideo && paused && idx === slideIdx ? (
                    <View pointerEvents="none" style={styles.pausedOverlay}>
                      <View style={styles.pausedCircle}>
                        <View style={{ marginLeft: 3 }}>
                          <PlayIcon size={28} color="#ffffff" />
                        </View>
                      </View>
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {isCurrentSlideVideo ? (
          <TouchableOpacity
            style={styles.mutePill}
            onPress={() => setMuted((prev) => !prev)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <VolumeIcon size={15} color="#ffffff" muted={muted} />
          </TouchableOpacity>
        ) : null}

        <Animated.View
          pointerEvents="none"
          style={[
            styles.heartOverlay,
            { opacity: heartOpacity, transform: [{ scale: heartScale }] },
          ]}
        >
          <HeartIcon size={96} active red />
        </Animated.View>

        {mediaList.length > 1 && (
          <View style={styles.counterBadge}>
            <Text style={styles.counterBadgeText}>
              {slideIdx + 1}/{mediaList.length}
            </Text>
          </View>
        )}

        {mediaList.length > 1 && (
          <View style={styles.dots}>
            {mediaList.map((m, i) => (
              <View
                key={m.id}
                style={[
                  styles.dot,
                  { backgroundColor: i === slideIdx ? theme.primary : "rgba(255,255,255,0.45)" },
                ]}
              />
            ))}
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <View style={styles.leftActions}>
          <TouchableOpacity
            style={styles.actionItem}
            onPress={() => onToggleLike(item.id)}
          >
            <HeartIcon
              size={25}
              color={theme.text}
              active={item.isLiked}
              red={item.isLiked}
            />
            <Text style={[styles.actionCount, { color: theme.text }]}>
              {item.likeCount}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionItem}
            onPress={() => router.push(`/post/${item.id}`)}
          >
            <CommentIcon size={24} color={theme.text} />
            <Text style={[styles.actionCount, { color: theme.text }]}>
              {item.commentCount}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionItem}
            onPress={() => onToggleRepost(item.id)}
          >
            <Ionicons
              name="repeat"
              size={25}
              color={item.isReposted ? "#00ba7c" : theme.text}
            />
            <Text
              style={[
                styles.actionCount,
                { color: item.isReposted ? "#00ba7c" : theme.text },
              ]}
            >
              {item.repostCount ?? 0}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionItem}
            onPress={() => onOpenShare(item)}
          >
            <ShareIcon size={24} color={theme.text} />
            <Text style={[styles.actionCount, { color: theme.text }]}>
              {item.shareCount ?? 0}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => onToggleBookmark(item.id)}>
          <BookmarkIcon size={24} color={theme.text} active={item.isBookmarked} />
        </TouchableOpacity>
      </View>

      <View style={styles.meta}>
        <Text style={[styles.likes, { color: theme.text }]}>
          {item.likeCount} {t.likes}
        </Text>
        {item.caption ? (
          <Text style={[styles.caption, { color: theme.text }]}>
            <Text
              style={styles.username}
              onPress={() => router.push(`/user/${encodeURIComponent(item.author.username)}`)}
            >
              {item.author.username}{" "}
            </Text>
            <RichCaptionTokens text={item.caption} />
          </Text>
        ) : null}
        {item.commentCount > 0 ? (
          <TouchableOpacity onPress={() => router.push(`/post/${item.id}`)}>
            <Text style={{ color: theme.secondaryText, fontSize: 13 }}>
              {item.commentCount} {t.comments}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={() => router.push(`/post/${item.id}`)}
          hitSlop={{ top: 4, bottom: 4, left: 0, right: 8 }}
        >
          <Text style={{ color: theme.secondaryText, fontSize: 13 }}>
            {t.addComment}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function HomeFeedScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryGroup[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [visiblePostId, setVisiblePostId] = useState<string | null>(null);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [sharePost, setSharePost] = useState<PostItem | null>(null);
  const [optionsPost, setOptionsPost] = useState<PostItem | null>(null);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [savingCaption, setSavingCaption] = useState(false);
  const loadingMoreRef = useRef(false);

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken> }) => {
      const first = viewableItems.find((v) => v.isViewable && v.item);
      setVisiblePostId(first?.item ? (first.item as PostItem).id : null);
    }
  ).current;

  const loadUnreadNotifications = useCallback(async () => {
    const res = await apiFetch<{ unreadCount?: number }>("/api/notifications");
    if (res.ok && typeof res.data.unreadCount === "number") {
      setUnreadNotifCount(res.data.unreadCount);
    }
  }, []);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const [postsRes, storiesRes, notifRes] = await Promise.all([
          apiFetch<{ posts?: PostItem[]; nextCursor?: string | null }>(
            `/api/posts?mode=all&limit=${PAGE_SIZE}`
          ),
          apiFetch<{ groups?: StoryGroup[] }>("/api/stories"),
          apiFetch<{ unreadCount?: number }>("/api/notifications"),
        ]);
        if (postsRes.ok && Array.isArray(postsRes.data.posts)) {
          setPosts(postsRes.data.posts);
          setNextCursor(postsRes.data.nextCursor ?? null);
          void setLocalCache("home_posts", postsRes.data.posts);
        }
        if (storiesRes.ok && Array.isArray(storiesRes.data.groups)) {
          setStories(storiesRes.data.groups);
          void setLocalCache("home_stories", storiesRes.data.groups);
        }
        if (notifRes.ok && typeof notifRes.data.unreadCount === "number") {
          setUnreadNotifCount(notifRes.data.unreadCount);
        }
      } finally {
        setInitialLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMoreRef.current || initialLoading || refreshing) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await apiFetch<{ posts?: PostItem[]; nextCursor?: string | null }>(
        `/api/posts?mode=all&limit=${PAGE_SIZE}&cursor=${encodeURIComponent(nextCursor)}`
      );
      if (res.ok && Array.isArray(res.data.posts)) {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const fresh = res.data.posts!.filter((p) => !seen.has(p.id));
          return [...prev, ...fresh];
        });
        setNextCursor(res.data.nextCursor ?? null);
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextCursor, initialLoading, refreshing]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getLocalCache<PostItem[]>("home_posts"),
      getLocalCache<StoryGroup[]>("home_stories"),
    ]).then(([cachedPosts, cachedStories]) => {
      if (!mounted) return;
      if (cachedPosts && cachedPosts.length > 0) {
        setPosts(cachedPosts);
        setInitialLoading(false);
      }
      if (cachedStories && cachedStories.length > 0) {
        setStories(cachedStories);
      }
      void loadAll(false);
    });
    return () => {
      mounted = false;
    };
  }, [loadAll]);

  useFocusEffect(
    useCallback(() => {
      void loadUnreadNotifications();
    }, [loadUnreadNotifications])
  );

  const toggleLike = async (postId: string, forceLike = false) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const snapshot = posts.find((p) => p.id === postId);
    if (!snapshot || (forceLike && snapshot.isLiked)) return;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
            ...p,
            isLiked: !p.isLiked,
            likeCount: Math.max(0, p.likeCount + (p.isLiked ? -1 : 1)),
          }
          : p
      )
    );
    const { ok } = await apiFetch(`/api/posts/${postId}/like`, { method: "POST" });
    if (!ok) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, isLiked: snapshot.isLiked, likeCount: snapshot.likeCount }
            : p
        )
      );
    }
  };

  const toggleRepost = async (postId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const snapshot = posts.find((p) => p.id === postId);
    if (!snapshot) return;
    const prevReposted = Boolean(snapshot.isReposted);
    const prevCount = snapshot.repostCount ?? 0;
    const nextReposted = !prevReposted;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              isReposted: nextReposted,
              repostCount: Math.max(0, prevCount + (nextReposted ? 1 : -1)),
            }
          : p
      )
    );
    const { ok, data } = await apiFetch<{ isReposted?: boolean; repostCount?: number }>(
      `/api/posts/${postId}/repost`,
      { method: "POST" }
    );
    if (ok && typeof data.isReposted === "boolean") {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                isReposted: data.isReposted,
                repostCount: Number(data.repostCount ?? 0),
              }
            : p
        )
      );
    } else if (!ok) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, isReposted: prevReposted, repostCount: prevCount }
            : p
        )
      );
    }
  };

  const toggleBookmark = async (postId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const snapshot = posts.find((p) => p.id === postId);
    if (!snapshot) return;
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isBookmarked: !p.isBookmarked } : p))
    );
    const { ok } = await apiFetch(`/api/posts/${postId}/bookmark`, { method: "POST" });
    if (!ok) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, isBookmarked: snapshot.isBookmarked } : p
        )
      );
    }
  };

  const toggleFollow = async (username: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const res = await apiFetch<{ isFollowing?: boolean; isRequested?: boolean }>(
      `/api/users/${encodeURIComponent(username)}/follow`,
      { method: "POST" }
    );
    if (res.ok) {
      setPosts((prev) =>
        prev.map((p) =>
          p.author.username === username
            ? {
              ...p,
              author: {
                ...p.author,
                isFollowing: Boolean(res.data.isFollowing),
                isRequested: Boolean(res.data.isRequested),
              },
            }
            : p
        )
      );
    }
  };

  const handleSelectCreateMode = (mode: "post" | "reels" | "story" | "live") => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    setCreateSheetOpen(false);
    router.push(`/(tabs)/create?mode=${mode}`);
  };

  const handleDeletePost = (post: PostItem) => {
    setOptionsPost(null);
    Alert.alert(t.deleteAction, t.deletePostConfirm, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch<{ error?: string }>(`/api/posts/${post.id}`, {
            method: "DELETE",
          });
          if (res.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
            setPosts((prev) => prev.filter((p) => p.id !== post.id));
          } else {
            Alert.alert(t.errorTitle, res.data.error || t.actionFailed);
          }
        },
      },
    ]);
  };

  const handleSaveEditedCaption = async () => {
    if (!editingPost || savingCaption) return;
    setSavingCaption(true);
    try {
      const res = await apiFetch<{ post?: PostItem; error?: string }>(
        `/api/posts/${editingPost.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ caption: editCaption }),
        }
      );
      if (res.ok && res.data.post) {
        const updated = res.data.post;
        setPosts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
        setEditingPost(null);
      } else {
        Alert.alert(t.errorTitle, res.data.error || t.actionFailed);
      }
    } finally {
      setSavingCaption(false);
    }
  };

  const myAvatarUri = resolveMediaUrl(user?.avatarUrl);
  const isOptionsAuthor = Boolean(optionsPost && user && optionsPost.author.id === user.id);

  const createModes: Array<{
    mode: "post" | "reels" | "story" | "live";
    label: string;
    renderIcon: () => React.ReactNode;
  }> = [
      { mode: "post", label: t.postTab, renderIcon: () => <SmallSvgIcon name="grid" size={20} color={theme.text} /> },
      { mode: "reels", label: t.reels, renderIcon: () => <ReelsIcon size={20} color={theme.text} /> },
      { mode: "story", label: t.story, renderIcon: () => <CreateIcon size={20} color={theme.text} /> },
      { mode: "live", label: t.live, renderIcon: () => <SmallSvgIcon name="live" size={20} color={theme.text} /> },
    ];

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      <View
        style={[
          styles.topHeader,
          {
            paddingTop: insets.top + 6,
            backgroundColor: theme.bg,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.topHeaderBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
            setCreateSheetOpen(true);
          }}
          accessibilityLabel={t.create}
        >
          <CreateIcon size={26} color={theme.text} />
        </TouchableOpacity>
        <InstagramWordmark height={28} color={theme.text} />
        <TouchableOpacity
          style={styles.topHeaderBtn}
          onPress={() => router.push("/notifications")}
          accessibilityLabel={t.notifications}
        >
          <HeartIcon size={24} color={theme.text} />
          {unreadNotifCount > 0 ? (
            <View style={[styles.unreadDot, { borderColor: theme.bg }]} />
          ) : null}
        </TouchableOpacity>
      </View>

      <FlatList
        style={[styles.list, { backgroundColor: theme.bg }]}
        contentContainerStyle={{ paddingBottom: Math.max(108, insets.bottom + 92) }}
        data={posts}
        keyExtractor={(item) => item.id}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAll(true)}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.storiesBar, { borderBottomColor: theme.border }]}
          >
            {/* "+ Your Story" avatar item */}
            <TouchableOpacity
              style={styles.storyItem}
              onPress={() => router.push("/(tabs)/create?mode=story")}
            >
              <View style={styles.yourStoryWrap}>
                <View style={[styles.storyRing, { borderColor: theme.border }]}>
                  {myAvatarUri ? (
                    <ExpoImage
                      source={{ uri: myAvatarUri }}
                      style={styles.storyAvatar}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={200}
                    />
                  ) : (
                    <View
                      style={[
                        styles.storyAvatar,
                        styles.avatarFallback,
                        { backgroundColor: theme.secondaryBg },
                      ]}
                    >
                      <SmallSvgIcon name="person" size={26} color={theme.secondaryText} />
                    </View>
                  )}
                </View>
                <View
                  style={[
                    styles.addStoryBadge,
                    { backgroundColor: theme.primary, borderColor: theme.bg },
                  ]}
                >
                  <PlusIcon size={12} color="#ffffff" />
                </View>
              </View>
              <Text style={[styles.storyName, { color: theme.text }]} numberOfLines={1}>
                {t.yourStory}
              </Text>
            </TouchableOpacity>

            {stories.map((g, idx) => {
              const uri = resolveMediaUrl(g.user.avatarUrl);
              return (
                <TouchableOpacity
                  key={g.user.id}
                  style={styles.storyItem}
                  onPress={() => router.push(`/story?groupIndex=${idx}`)}
                >
                  <View
                    style={[
                      styles.storyRing,
                      { borderColor: g.hasUnread ? "#FF0169" : theme.border },
                    ]}
                  >
                    {uri ? (
                      <ExpoImage
                        source={{ uri }}
                        style={styles.storyAvatar}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={200}
                      />
                    ) : (
                      <View style={[styles.storyAvatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                  </View>
                  <Text style={[styles.storyName, { color: theme.text }]} numberOfLines={1}>
                    {g.user.username}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        }
        ListEmptyComponent={
          initialLoading ? (
            <FeedSkeletonList />
          ) : !refreshing ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t.noPosts}</Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={theme.secondaryText} />
            </View>
          ) : !nextCursor && posts.length > 0 ? (
            <View style={styles.caughtUpWrap}>
              <View style={[styles.caughtUpRing, { borderColor: theme.primary }]}>
                <SmallSvgIcon name="checkmark" size={26} color={theme.primary} />
              </View>
              <Text style={[styles.caughtUpTitle, { color: theme.text }]}>
                {t.allCaughtUp}
              </Text>
              <Text style={[styles.caughtUpDesc, { color: theme.secondaryText }]}>
                {t.allCaughtUpDesc}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <FeedPostRow
            item={item}
            isVisible={visiblePostId === item.id}
            currentUserId={user?.id}
            onToggleLike={toggleLike}
            onToggleRepost={toggleRepost}
            onToggleBookmark={toggleBookmark}
            onToggleFollow={toggleFollow}
            onOpenShare={(post) => setSharePost(post)}
            onOpenOptions={(post) => setOptionsPost(post)}
          />
        )}
      />

      {/* 4-Mode Create Action Sheet */}
      <Modal
        visible={createSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateSheetOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setCreateSheetOpen(false)} />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>
            <Text style={[styles.sheetTitle, { color: theme.text, borderBottomColor: theme.border }]}>
              {t.create}
            </Text>
            {createModes.map((item) => (
              <TouchableOpacity
                key={item.mode}
                style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                onPress={() => handleSelectCreateMode(item.mode)}
              >
                <View style={[styles.createIconCircle, { backgroundColor: theme.secondaryBg }]}>
                  {item.renderIcon()}
                </View>
                <Text style={[styles.sheetOptionText, { color: theme.text }]}>{item.label}</Text>
                <SmallSvgIcon name="chevron-right" size={18} color={theme.secondaryText} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.sheetCancelBtn, { backgroundColor: theme.secondaryBg }]}
              onPress={() => setCreateSheetOpen(false)}
            >
              <Text style={[styles.sheetCancelText, { color: theme.text }]}>{t.cancel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Post Options Bottom Sheet */}
      <Modal
        visible={Boolean(optionsPost)}
        transparent
        animationType="slide"
        onRequestClose={() => setOptionsPost(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setOptionsPost(null)} />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>
            {isOptionsAuthor && optionsPost ? (
              <>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={() => {
                    const target = optionsPost;
                    setOptionsPost(null);
                    setEditCaption(target.caption || "");
                    setEditingPost(target);
                  }}
                >
                  <SmallSvgIcon name="edit" size={21} color={theme.text} />
                  <Text style={[styles.sheetOptionText, { color: theme.text }]}>
                    {t.editPost}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={() => handleDeletePost(optionsPost)}
                >
                  <SmallSvgIcon name="trash" size={21} color={theme.danger} />
                  <Text style={[styles.sheetOptionText, { color: theme.danger }]}>
                    {t.deleteAction}
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            {optionsPost ? (
              <>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={() => {
                    const target = optionsPost;
                    setOptionsPost(null);
                    setSharePost(target);
                  }}
                >
                  <ShareIcon size={21} color={theme.text} />
                  <Text style={[styles.sheetOptionText, { color: theme.text }]}>
                    {t.sharePost}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={() => {
                    const username = optionsPost.author.username;
                    setOptionsPost(null);
                    router.push(`/user/${encodeURIComponent(username)}`);
                  }}
                >
                  <SmallSvgIcon name="profile-circle" size={21} color={theme.text} />
                  <Text style={[styles.sheetOptionText, { color: theme.text }]}>
                    {t.viewProfile}
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetCancelBtn, { backgroundColor: theme.secondaryBg }]}
              onPress={() => setOptionsPost(null)}
            >
              <Text style={[styles.sheetCancelText, { color: theme.text }]}>{t.cancel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Edit Caption Modal */}
      <Modal
        visible={Boolean(editingPost)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingPost(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setEditingPost(null)} />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>
            <Text style={[styles.sheetTitle, { color: theme.text, borderBottomColor: theme.border }]}>
              {t.editPost}
            </Text>
            <View style={styles.editModalBody}>
              <TextInput
                style={[
                  styles.editCaptionInput,
                  {
                    color: theme.text,
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                  },
                ]}
                multiline
                placeholder={t.captionPlaceholder}
                placeholderTextColor={theme.secondaryText}
                value={editCaption}
                onChangeText={setEditCaption}
                autoFocus
              />
              <View style={styles.editActionsRow}>
                <TouchableOpacity
                  style={[styles.editActionBtn, { backgroundColor: theme.secondaryBg }]}
                  onPress={() => setEditingPost(null)}
                >
                  <Text style={{ color: theme.text, fontWeight: "600" }}>{t.cancel}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.editActionBtn, { backgroundColor: theme.primaryButton }]}
                  disabled={savingCaption}
                  onPress={handleSaveEditedCaption}
                >
                  {savingCaption ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={{ color: "#ffffff", fontWeight: "600" }}>{t.saveChanges}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Share Post Bottom Sheet */}
      <SharePostSheet
        visible={Boolean(sharePost)}
        postId={sharePost?.id ?? null}
        postAuthorUsername={sharePost?.author.username}
        onClose={() => setSharePost(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 0.5,
  },
  topHeaderBtn: {
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  unreadDot: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: "#ed4956",
    borderWidth: 1.5,
  },
  brandWordmark: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  list: { flex: 1 },
  storiesBar: { paddingHorizontal: 12, paddingVertical: 10, gap: 14, borderBottomWidth: 0.5 },
  storyItem: { alignItems: "center", width: 72 },
  yourStoryWrap: { position: "relative" },
  storyRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2.5,
    padding: 2.5,
    justifyContent: "center",
    alignItems: "center",
  },
  storyAvatar: { width: 58, height: 58, borderRadius: 29 },
  avatarFallback: { justifyContent: "center", alignItems: "center" },
  addStoryBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  storyName: { fontSize: 12, marginTop: 4 },
  empty: { paddingTop: 120, alignItems: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "600" },
  card: { marginBottom: 14, borderBottomWidth: 0.5, paddingBottom: 14 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  headerAuthor: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerTextWrap: { flex: 1 },
  usernameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  followPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  followPillText: { fontSize: 12, fontWeight: "600" },
  moreBtn: { padding: 4 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  username: { fontWeight: "600", fontSize: 14 },
  timeDot: { fontSize: 12 },
  location: { fontSize: 12 },
  mediaWrap: { position: "relative" },
  imageFallback: {
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  imageFallbackText: {
    fontSize: 13,
    fontWeight: "500",
  },
  retryPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  retryPillText: {
    fontSize: 13,
    fontWeight: "600",
  },
  pausedOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  pausedCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  mutePill: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.62)",
    justifyContent: "center",
    alignItems: "center",
  },
  heartOverlay: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  counterBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    backgroundColor: "rgba(0,0,0,0.68)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  counterBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 10 },
  leftActions: { flexDirection: "row", gap: 16, alignItems: "center" },
  actionItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  actionCount: { fontSize: 14, fontWeight: "600" },
  meta: { paddingHorizontal: 14, paddingTop: 8, gap: 4 },
  likes: { fontWeight: "600", fontSize: 14 },
  caption: { fontSize: 14, lineHeight: 20 },
  tokenLink: { fontWeight: "500" },
  skeletonLine: { borderRadius: 6 },
  skeletonIcon: { width: 24, height: 24, borderRadius: 12 },
  footerLoader: { paddingVertical: 20, alignItems: "center", justifyContent: "center" },
  caughtUpWrap: {
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 6,
  },
  caughtUpRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  caughtUpTitle: { fontSize: 16, fontWeight: "700" },
  caughtUpDesc: { fontSize: 13 },
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  bottomSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
  },
  sheetHandleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    paddingBottom: 12,
    borderBottomWidth: 0.5,
  },
  sheetOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 0.5,
  },
  createIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  sheetOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
  },
  sheetCancelBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: "600",
  },
  editModalBody: {
    paddingTop: 12,
    gap: 12,
  },
  editCaptionInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 96,
    textAlignVertical: "top",
    fontSize: 14,
  },
  editActionsRow: {
    flexDirection: "row",
    gap: 10,
  },
  editActionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
});
