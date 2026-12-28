import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ScrollView,
  Animated,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { getLocalCache, setLocalCache } from "@/lib/cache";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface PostItem {
  id: string;
  caption: string | null;
  location: string | null;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  author: {
    id: string;
    username: string;
    avatarUrl: string;
  };
  media: Array<{
    id: string;
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType: "IMAGE" | "VIDEO";
  }>;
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
  onToggleLike,
  onToggleBookmark,
}: {
  item: PostItem;
  onToggleLike: (id: string, forceLike?: boolean) => void;
  onToggleBookmark: (id: string) => void;
}) {
  const router = useRouter();
  const { theme, t } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [slideIdx, setSlideIdx] = useState(0);
  const lastTapRef = useRef(0);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const mediaList = Array.isArray(item.media) ? item.media : [];

  const triggerHeartBurst = () => {
    heartScale.setValue(0.3);
    heartOpacity.setValue(1);
    Animated.sequence([
      Animated.spring(heartScale, { toValue: 1.15, useNativeDriver: true, friction: 4 }),
      Animated.timing(heartOpacity, { toValue: 0, duration: 320, delay: 220, useNativeDriver: true }),
    ]).start();
  };

  const handleMediaPress = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      triggerHeartBurst();
      if (!item.isLiked) onToggleLike(item.id, true);
    }
    lastTapRef.current = now;
  };

  const avatarUri = resolveMediaUrl(item.author.avatarUrl);

  return (
    <View style={[styles.card, { borderBottomColor: theme.border }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => router.push(`/user/${encodeURIComponent(item.author.username)}`)}
      >
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
        )}
        <View>
          <Text style={[styles.username, { color: theme.text }]}>{item.author.username}</Text>
          {item.location ? (
            <Text style={[styles.location, { color: theme.secondaryText }]}>{item.location}</Text>
          ) : null}
        </View>
      </TouchableOpacity>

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
          {mediaList.map((m) => {
            const mediaUri = resolveMediaUrl(m.thumbnailUrl || m.mediaUrl);
            return (
              <TouchableOpacity key={m.id} activeOpacity={1} onPress={handleMediaPress}>
                <View style={{ width: screenW, height: screenW, backgroundColor: theme.secondaryBg }}>
                  {mediaUri ? (
                    <Image
                      source={{ uri: mediaUri }}
                      style={{ width: screenW, height: screenW }}
                      resizeMode="cover"
                    />
                  ) : null}
                  {m.mediaType === "VIDEO" ? (
                    <View style={styles.videoBadge}>
                      <Ionicons name="videocam" size={14} color="#ffffff" />
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.heartOverlay,
            { opacity: heartOpacity, transform: [{ scale: heartScale }] },
          ]}
        >
          <Ionicons name="heart" size={92} color="#ffffff" />
        </Animated.View>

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
          <TouchableOpacity onPress={() => onToggleLike(item.id)}>
            <Ionicons
              name={item.isLiked ? "heart" : "heart-outline"}
              size={26}
              color={item.isLiked ? theme.danger : theme.text}
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push(`/post/${item.id}`)}>
            <Ionicons name="chatbubble-outline" size={24} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/messages")}>
            <Ionicons name="paper-plane-outline" size={24} color={theme.text} />
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => onToggleBookmark(item.id)}>
          <Ionicons
            name={item.isBookmarked ? "bookmark" : "bookmark-outline"}
            size={24}
            color={theme.text}
          />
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
  const loadingMoreRef = useRef(false);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    }
    try {
      const [postsRes, storiesRes] = await Promise.all([
        apiFetch<{ posts?: PostItem[]; nextCursor?: string | null }>(
          `/api/posts?mode=all&limit=${PAGE_SIZE}`
        ),
        apiFetch<{ groups?: StoryGroup[] }>("/api/stories"),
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
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  const toggleLike = async (postId: string, forceLike = false) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        if (forceLike && p.isLiked) return p;
        return {
          ...p,
          isLiked: !p.isLiked,
          likeCount: Math.max(0, p.likeCount + (p.isLiked ? -1 : 1)),
        };
      })
    );
    await apiFetch(`/api/posts/${postId}/like`, { method: "POST" });
  };

  const toggleBookmark = async (postId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isBookmarked: !p.isBookmarked } : p))
    );
    await apiFetch(`/api/posts/${postId}/bookmark`, { method: "POST" });
  };

  const myAvatarUri = resolveMediaUrl(user?.avatarUrl);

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
          onPress={() => router.push("/(tabs)/create")}
          accessibilityLabel={t.create}
        >
          <Ionicons name="add" size={28} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.brandWordmark, { color: theme.text }]}>Instagram</Text>
        <TouchableOpacity
          style={styles.topHeaderBtn}
          onPress={() => router.push("/notifications")}
          accessibilityLabel={t.notifications}
        >
          <Ionicons name="heart-outline" size={25} color={theme.text} />
        </TouchableOpacity>
      </View>

      <FlatList
        style={[styles.list, { backgroundColor: theme.bg }]}
        contentContainerStyle={{ paddingBottom: Math.max(108, insets.bottom + 92) }}
      data={posts}
      keyExtractor={(item) => item.id}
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
            onPress={() => router.push("/(tabs)/create")}
          >
            <View style={styles.yourStoryWrap}>
              <View style={[styles.storyRing, { borderColor: theme.border }]}>
                {myAvatarUri ? (
                  <Image source={{ uri: myAvatarUri }} style={styles.storyAvatar} />
                ) : (
                  <View
                    style={[
                      styles.storyAvatar,
                      styles.avatarFallback,
                      { backgroundColor: theme.secondaryBg },
                    ]}
                  >
                    <Ionicons name="person" size={26} color={theme.secondaryText} />
                  </View>
                )}
              </View>
              <View
                style={[
                  styles.addStoryBadge,
                  { backgroundColor: theme.primary, borderColor: theme.bg },
                ]}
              >
                <Ionicons name="add" size={14} color="#ffffff" />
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
                    <Image source={{ uri }} style={styles.storyAvatar} />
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
        ) : null
      }
      renderItem={({ item }) => (
        <FeedPostRow
          item={item}
          onToggleLike={toggleLike}
          onToggleBookmark={toggleBookmark}
        />
      )}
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
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  username: { fontWeight: "600", fontSize: 14 },
  location: { fontSize: 12 },
  mediaWrap: { position: "relative" },
  videoBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  heartOverlay: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 10 },
  leftActions: { flexDirection: "row", gap: 16, alignItems: "center" },
  meta: { paddingHorizontal: 14, paddingTop: 8, gap: 4 },
  likes: { fontWeight: "600", fontSize: 14 },
  caption: { fontSize: 14, lineHeight: 20 },
  tokenLink: { fontWeight: "500" },
  skeletonLine: { borderRadius: 6 },
  skeletonIcon: { width: 24, height: 24, borderRadius: 12 },
  footerLoader: { paddingVertical: 20, alignItems: "center", justifyContent: "center" },
});
