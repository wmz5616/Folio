import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Dimensions,
  ScrollView,
  Animated,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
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
    mediaType: "IMAGE" | "VIDEO";
  }>;
}

interface StoryGroup {
  user: { id: string; username: string; avatarUrl: string };
  hasUnread: boolean;
  stories: Array<{ id: string; mediaUrl: string; caption?: string | null }>;
}

const SCREEN_W = Dimensions.get("window").width;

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
  const [slideIdx, setSlideIdx] = useState(0);
  const lastTapRef = useRef(0);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;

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
            const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
            setSlideIdx(idx);
          }}
        >
          {item.media.map((m) => (
            <TouchableOpacity key={m.id} activeOpacity={1} onPress={handleMediaPress}>
              <Image
                source={{ uri: resolveMediaUrl(m.mediaUrl) }}
                style={[styles.media, { backgroundColor: theme.secondaryBg }]}
                resizeMode="cover"
              />
            </TouchableOpacity>
          ))}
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

        {item.media.length > 1 && (
          <View style={styles.dots}>
            {item.media.map((m, i) => (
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
              color={item.isLiked ? "#ff3040" : theme.text}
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
            <Text style={styles.username}>{item.author.username} </Text>
            {item.caption}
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
  const { theme, t } = useTheme();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryGroup[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    const [postsRes, storiesRes] = await Promise.all([
      apiFetch<{ posts?: PostItem[] }>("/api/posts"),
      apiFetch<{ groups?: StoryGroup[] }>("/api/stories"),
    ]);
    if (postsRes.ok && Array.isArray(postsRes.data.posts)) {
      setPosts(postsRes.data.posts);
    }
    if (storiesRes.ok && Array.isArray(storiesRes.data.groups)) {
      setStories(storiesRes.data.groups);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadAll();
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

  return (
    <FlatList
      style={[styles.list, { backgroundColor: theme.bg }]}
      contentContainerStyle={{ paddingBottom: 96 }}
      data={posts}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={loadAll} tintColor={theme.text} />
      }
      ListHeaderComponent={
        stories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.storiesBar, { borderBottomColor: theme.border }]}
          >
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
        ) : null
      }
      ListEmptyComponent={
        !refreshing ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>{t.noPosts}</Text>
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
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  storiesBar: { paddingHorizontal: 12, paddingVertical: 10, gap: 14, borderBottomWidth: 0.5 },
  storyItem: { alignItems: "center", width: 72 },
  storyRing: { width: 68, height: 68, borderRadius: 34, borderWidth: 2.5, padding: 2.5, justifyContent: "center", alignItems: "center" },
  storyAvatar: { width: 58, height: 58, borderRadius: 29 },
  storyName: { fontSize: 12, marginTop: 4 },
  empty: { paddingTop: 120, alignItems: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "600" },
  card: { marginBottom: 14, borderBottomWidth: 0.5, paddingBottom: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  username: { fontWeight: "600", fontSize: 14 },
  location: { fontSize: 12 },
  mediaWrap: { position: "relative" },
  media: { width: SCREEN_W, height: SCREEN_W },
  heartOverlay: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 10 },
  leftActions: { flexDirection: "row", gap: 16, alignItems: "center" },
  meta: { paddingHorizontal: 14, paddingTop: 8, gap: 4 },
  likes: { fontWeight: "600", fontSize: 14 },
  caption: { fontSize: 14, lineHeight: 20 },
});
