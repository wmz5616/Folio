import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ActivityIndicator,
  RefreshControl,
  Keyboard,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { getLocalCache, setLocalCache } from "@/lib/cache";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

interface ExplorePost {
  id: string;
  type?: "POST" | "CAROUSEL" | "REEL";
  media?: Array<{
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType?: "IMAGE" | "VIDEO";
  }>;
}

interface TrendingTag {
  name: string;
  postCount: number;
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

interface SearchHistoryItem {
  id: string;
  query: string;
  type: "user" | "hashtag" | "text" | string;
  user?: SearchUser | null;
  createdAt: string;
}

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    recent: string;
    clearAll: string;
    noRecentSearches: string;
  }
> = {
  "zh-CN": {
    recent: "最近搜索",
    clearAll: "全部清除",
    noRecentSearches: "暂无最近搜索",
  },
  "zh-TW": {
    recent: "最近搜尋",
    clearAll: "全部清除",
    noRecentSearches: "尚無最近搜尋",
  },
  en: {
    recent: "Recent",
    clearAll: "Clear all",
    noRecentSearches: "No recent searches",
  },
  ja: {
    recent: "最近の検索",
    clearAll: "すべてクリア",
    noRecentSearches: "最近の検索はありません",
  },
  ko: {
    recent: "최근 검색 항목",
    clearAll: "모두 지우기",
    noRecentSearches: "최근 검색 기록이 없습니다",
  },
};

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
  const { theme, t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [trendingTags, setTrendingTags] = useState<TrendingTag[]>([]);
  const [recentHistory, setRecentHistory] = useState<SearchHistoryItem[]>([]);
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
        trendingTags?: TrendingTag[];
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
          if (Array.isArray(data.trendingTags)) {
            setTrendingTags(data.trendingTags);
          }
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

  const loadHistory = useCallback(async () => {
    const { ok, data } = await apiFetch<{ history?: SearchHistoryItem[] }>(
      "/api/search/history"
    );
    if (ok && Array.isArray(data.history)) {
      setRecentHistory(data.history);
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
    if (searchFocused && query.trim().length === 0) {
      void loadHistory();
    }
  }, [searchFocused, query, loadHistory]);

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

  const recordHistory = (payload: {
    query: string;
    targetId?: string;
    type: "user" | "hashtag" | "text";
  }) => {
    apiFetch("/api/search/history", {
      method: "POST",
      body: JSON.stringify(payload),
    }).catch(() => {});
  };

  const removeHistoryItem = async (id: string) => {
    setRecentHistory((prev) => prev.filter((item) => item.id !== id));
    await apiFetch(`/api/search/history?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  };

  const clearAllHistory = async () => {
    setRecentHistory([]);
    await apiFetch("/api/search/history", { method: "DELETE" });
  };

  const handleCancelSearch = () => {
    setQuery("");
    setSearchFocused(false);
    Keyboard.dismiss();
  };

  const bottomPad = Math.max(108, insets.bottom + 96);
  const showRecent = searchFocused && query.trim().length === 0;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <View style={styles.searchHeaderRow}>
        <View style={[styles.searchBar, { backgroundColor: theme.secondaryBg, flex: 1 }]}>
          <Ionicons name="search" size={18} color={theme.secondaryText} />
          <TextInput
            style={[styles.input, { color: theme.text }]}
            placeholder={t.searchPlaceholder}
            placeholderTextColor={theme.secondaryText}
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            autoCapitalize="none"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery("")}>
              <Ionicons name="close-circle" size={18} color={theme.secondaryText} />
            </TouchableOpacity>
          )}
        </View>
        {searchFocused && (
          <TouchableOpacity onPress={handleCancelSearch} style={styles.cancelBtn}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: "500" }}>
              {t.cancel}
            </Text>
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
                    onPress={() => {
                      recordHistory({ query: tg.name, type: "hashtag" });
                      router.push(`/tag/${encodeURIComponent(tg.name)}`);
                    }}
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
                onPress={() => {
                  recordHistory({
                    query: item.username,
                    targetId: item.id,
                    type: "user",
                  });
                  router.push(`/user/${encodeURIComponent(item.username)}`);
                }}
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
      ) : showRecent ? (
        <FlatList
          data={recentHistory}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: bottomPad }}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <View style={styles.recentHeader}>
              <Text style={[styles.recentTitle, { color: theme.text }]}>{l.recent}</Text>
              {recentHistory.length > 0 && (
                <TouchableOpacity onPress={clearAllHistory}>
                  <Text style={{ color: theme.primary, fontSize: 13, fontWeight: "600" }}>
                    {l.clearAll}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{l.noRecentSearches}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const userAvatar = resolveMediaUrl(item.user?.avatarUrl);
            const isTag = item.type === "hashtag";
            return (
              <TouchableOpacity
                style={styles.userRow}
                onPress={() => {
                  if (item.type === "user" && item.user?.username) {
                    router.push(`/user/${encodeURIComponent(item.user.username)}`);
                  } else if (isTag) {
                    router.push(`/tag/${encodeURIComponent(item.query.replace(/^#/, ""))}`);
                  } else {
                    setQuery(item.query);
                  }
                }}
              >
                {item.type === "user" && userAvatar ? (
                  <Image source={{ uri: userAvatar }} style={styles.avatar} />
                ) : (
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
                    {isTag ? (
                      <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>#</Text>
                    ) : (
                      <Ionicons name="search" size={18} color={theme.secondaryText} />
                    )}
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                    {isTag
                      ? `#${item.query.replace(/^#/, "")}`
                      : item.user?.username || item.query}
                  </Text>
                  {item.user?.fullName ? (
                    <Text
                      style={{ color: theme.secondaryText, fontSize: 13 }}
                      numberOfLines={1}
                    >
                      {item.user.fullName}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  onPress={() => removeHistoryItem(item.id)}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="close" size={18} color={theme.secondaryText} />
                </TouchableOpacity>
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
          ListHeaderComponent={
            trendingTags.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tagStrip}
              >
                {trendingTags.map((tg) => (
                  <TouchableOpacity
                    key={tg.name}
                    onPress={() => router.push(`/tag/${encodeURIComponent(tg.name)}`)}
                    style={[
                      styles.tagPill,
                      {
                        backgroundColor: theme.secondaryBg,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.tagPillText, { color: theme.text }]}>
                      #{tg.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null
          }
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
            const isReel = item.type === "REEL" || firstMedia?.mediaType === "VIDEO";
            const isCarousel =
              !isReel && (item.type === "CAROUSEL" || (item.media?.length ?? 0) > 1);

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
                {(isReel || isCarousel) && (
                  <View pointerEvents="none" style={styles.tileBadge}>
                    <Ionicons
                      name={isReel ? "film" : "copy"}
                      size={16}
                      color="#ffffff"
                      style={styles.tileBadgeIcon}
                    />
                  </View>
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
  searchHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  input: { flex: 1, fontSize: 15 },
  tagStrip: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
  },
  tagPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 0.5,
  },
  tagPillText: {
    fontSize: 13,
    fontWeight: "600",
  },
  recentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  recentTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  username: { fontSize: 14, fontWeight: "600" },
  tileBadge: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  tileBadgeIcon: {
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  skeletonRow: { flexDirection: "row" },
  skeletonTile: { flex: 1, aspectRatio: 1, borderWidth: 0.5 },
  empty: { paddingTop: 100, alignItems: "center" },
});
