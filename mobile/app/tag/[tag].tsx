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
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface TagPost {
  id: string;
  media?: Array<{ mediaUrl: string; thumbnailUrl?: string | null }>;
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
        const { ok, data } = await apiFetch<{ posts?: TagPost[] }>(
          `/api/explore/tags/${encodeURIComponent(cleanTag)}`
        );
        if (ok && Array.isArray(data.posts)) setPosts(data.posts);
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
            <View style={[styles.badge, { backgroundColor: theme.secondaryBg }]}>
              <Text style={{ color: theme.text, fontSize: 28, fontWeight: "700" }}>#</Text>
            </View>
            <View>
              <Text style={[styles.title, { color: theme.text }]}>#{cleanTag}</Text>
              <Text style={{ color: theme.secondaryText, fontSize: 13 }}>
                {posts.length} {t.posts}
              </Text>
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
          const firstMedia = item.media?.[0];
          const uri = resolveMediaUrl(firstMedia?.thumbnailUrl || firstMedia?.mediaUrl);
          return (
            <TouchableOpacity onPress={() => router.push(`/post/${item.id}`)}>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={{ width: tileSize, height: tileSize, borderWidth: 0.5, borderColor: theme.bg }}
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
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderBottomWidth: 0.5 },
  badge: { width: 64, height: 64, borderRadius: 32, justifyContent: "center", alignItems: "center" },
  title: { fontSize: 20, fontWeight: "700" },
  empty: { paddingTop: 80, alignItems: "center" },
});
