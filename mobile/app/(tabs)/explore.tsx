import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { getLocalCache, setLocalCache } from "@/lib/cache";
import { useTheme } from "@/context/ThemeContext";

interface ExplorePost {
  id: string;
  media?: Array<{ mediaUrl: string; thumbnailUrl?: string | null }>;
}

interface SearchUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
}

interface SearchTag {
  id: string;
  name: string;
  postCount: number;
}

const SKELETON_ROWS = [0, 1, 2, 3, 4];

function ExploreGridSkeleton() {
  const { theme } = useTheme();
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
      {SKELETON_ROWS.map((row) => (
        <View key={row} style={styles.skeletonRow}>
          {[0, 1, 2].map((col) => (
            <View
              key={col}
              style={[
                styles.skeletonTile,
                { backgroundColor: theme.secondaryBg, borderColor: theme.bg },
              ]}
            />
          ))}
        </View>
      ))}
    </Animated.View>
  );
}

export default function ExploreScreen() {
  const router = useRouter();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const [query, setQuery] = useState("");
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [users, setUsers] = useState<SearchUser[]>([]);
  const [tags, setTags] = useState<SearchTag[]>([]);
  const [searching, setSearching] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadingMoreRef = useRef(false);

  const loadExplore = useCallback(async (isRefresh = false, cursor?: string | null) => {
    if (cursor) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else if (isRefresh) {
      setRefreshing(true);
    }
    try {
      const qs = new URLSearchParams({ limit: "24" });
      if (cursor) qs.set("cursor", cursor);
      const { ok, data } = await apiFetch<{
        posts?: ExplorePost[];
        nextCursor?: string | null;
      }>(`/api/explore?${qs.toString()}`);
      if (ok && Array.isArray(data.posts)) {
        if (cursor) {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...data.posts!.filter((p) => !seen.has(p.id))];
          });
        } else {
          setPosts(data.posts);
          void setLocalCache("explore_posts", data.posts);
        }
        setNextCursor(data.nextCursor ?? null);
      }
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    getLocalCache<ExplorePost[]>("explore_posts").then((cached) => {
      if (mounted && cached && cached.length > 0) {
        setPosts(cached);
        setInitialLoading(false);
      }
      void loadExplore(false, null);
    });
    return () => {
      mounted = false;
    };
  }, [loadExplore]);

  useEffect(() => {
    let active = true;
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers([]);
      setTags([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{ users?: SearchUser[]; hashtags?: SearchTag[] }>(
        `/api/search?q=${encodeURIComponent(trimmed)}`
      );
      if (!active) return;
      if (ok) {
        setUsers(Array.isArray(data.users) ? data.users : []);
        setTags(Array.isArray(data.hashtags) ? data.hashtags : []);
      }
      setSearching(false);
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const bottomPad = Math.max(108, insets.bottom + 96);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <View style={[styles.searchBar, { backgroundColor: theme.secondaryBg }]}>
        <Ionicons name="search" size={18} color={theme.secondaryText} />
        <TextInput
          style={[styles.input, { color: theme.text }]}
          placeholder={t.searchPlaceholder}
          placeholderTextColor={theme.secondaryText}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery("")}>
            <Ionicons name="close-circle" size={18} color={theme.secondaryText} />
          </TouchableOpacity>
        )}
      </View>

      {query.trim().length > 0 ? (
        <FlatList
          data={users}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(u) => u.id}
          ListEmptyComponent={
            !searching && tags.length === 0 ? (
              <View style={styles.empty}>
                <Text style={{ color: theme.secondaryText }}>{t.noResults}</Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            tags.length > 0 ? (
              <View>
                {tags.map((tg) => (
                  <TouchableOpacity
                    key={tg.id}
                    style={styles.userRow}
                    onPress={() => router.push(`/tag/${encodeURIComponent(tg.name)}`)}
                  >
                    <View
                      style={[
                        styles.avatar,
                        {
                          backgroundColor: theme.secondaryBg,
                          justifyContent: "center",
                          alignItems: "center",
                        },
                      ]}
                    >
                      <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>#</Text>
                    </View>
                    <View>
                      <Text style={[styles.username, { color: theme.text }]}>#{tg.name}</Text>
                      <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                        {tg.postCount} {t.posts}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const uri = resolveMediaUrl(item.avatarUrl);
            return (
              <TouchableOpacity
                style={styles.userRow}
                onPress={() => router.push(`/user/${encodeURIComponent(item.username)}`)}
              >
                {uri ? (
                  <Image source={{ uri }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                )}
                <View>
                  <Text style={[styles.username, { color: theme.text }]}>{item.username}</Text>
                  <Text style={{ color: theme.secondaryText, fontSize: 13 }}>{item.fullName}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <FlatList
          data={posts}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          numColumns={3}
          keyExtractor={(p) => p.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadExplore(true, null)}
              tintColor={theme.text}
              colors={[theme.text]}
              progressBackgroundColor={theme.elevated}
            />
          }
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (nextCursor && !loadingMoreRef.current) {
              void loadExplore(false, nextCursor);
            }
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 18, alignItems: "center" }}>
                <ActivityIndicator size="small" color={theme.secondaryText} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            initialLoading ? (
              <ExploreGridSkeleton />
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 14,
    marginVertical: 10,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
  },
  input: { flex: 1, fontSize: 15 },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  username: { fontSize: 14, fontWeight: "600" },
  skeletonRow: { flexDirection: "row" },
  skeletonTile: { flex: 1, aspectRatio: 1, borderWidth: 0.5 },
  empty: { paddingTop: 100, alignItems: "center" },
});
