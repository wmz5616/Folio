import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface TagPost {
  id: string;
  type?: "POST" | "CAROUSEL" | "REEL";
  media?: Array<{
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType?: "IMAGE" | "VIDEO";
  }>;
}

function safeDecodeTag(raw?: string): string {
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function HashtagScreen() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const router = useRouter();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const cleanTag = safeDecodeTag(tag);
  const [posts, setPosts] = useState<TagPost[]>([]);
  const [postCount, setPostCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!cleanTag) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      try {
        const { ok, data } = await apiFetch<{ posts?: TagPost[]; postCount?: number }>(
          `/api/explore/tags/${encodeURIComponent(cleanTag)}`
        );
        if (ok && Array.isArray(data.posts)) {
          setPosts(data.posts);
          setPostCount(
            typeof data.postCount === "number" ? data.postCount : data.posts.length
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cleanTag]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen options={{ title: `#${cleanTag}` }} />
      <FlatList
        data={posts}
        numColumns={3}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        ListHeaderComponent={
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View
              style={[
                styles.badge,
                { backgroundColor: theme.secondaryBg, borderColor: theme.border },
              ]}
            >
              <Text style={{ color: theme.text, fontSize: 28, fontWeight: "700" }}>#</Text>
            </View>
            <View style={styles.headerInfo}>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                #{cleanTag}
              </Text>
              <View style={[styles.countPill, { backgroundColor: theme.secondaryBg }]}>
                <Text style={[styles.countPillText, { color: theme.text }]}>
                  {postCount} {t.posts}
                </Text>
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.empty}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noPosts}</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const mediaList = Array.isArray(item.media) ? item.media : [];
          const firstMedia = mediaList[0];
          const uri = resolveMediaUrl(firstMedia?.thumbnailUrl || firstMedia?.mediaUrl);
          const isReel = item.type === "REEL" || firstMedia?.mediaType === "VIDEO";
          const isCarousel = !isReel && (item.type === "CAROUSEL" || mediaList.length > 1);

          return (
            <TouchableOpacity
              style={{ position: "relative" }}
              onPress={() => router.push(`/post/${item.id}`)}
            >
              {uri ? (
                <Image
                  source={{ uri }}
                  style={{
                    width: tileSize,
                    height: tileSize,
                    borderWidth: 0.5,
                    borderColor: theme.bg,
                  }}
                />
              ) : (
                <View
                  style={{
                    width: tileSize,
                    height: tileSize,
                    borderWidth: 0.5,
                    backgroundColor: theme.secondaryBg,
                    borderColor: theme.bg,
                  }}
                />
              )}

              {isReel ? (
                <View style={styles.cornerBadge}>
                  <Ionicons name="play" size={14} color="#ffffff" />
                </View>
              ) : isCarousel ? (
                <View style={styles.cornerBadge}>
                  <Ionicons name="copy-outline" size={14} color="#ffffff" />
                </View>
              ) : null}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderBottomWidth: 0.5,
  },
  badge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  headerInfo: {
    flex: 1,
    alignItems: "flex-start",
    gap: 6,
  },
  title: { fontSize: 20, fontWeight: "700" },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: "600",
  },
  cornerBadge: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.48)",
    justifyContent: "center",
    alignItems: "center",
  },
  empty: { paddingTop: 80, alignItems: "center" },
});
