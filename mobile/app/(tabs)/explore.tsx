import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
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

type SearchTab = "top" | "accounts" | "reels" | "tags" | "audio" | "places";

interface ExplorePost {
  id: string;
  type?: "POST" | "CAROUSEL" | "REEL";
  viewCount?: number;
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
  isVerified?: boolean;
}

interface SearchTag {
  id: string;
  name: string;
  postCount: number;
}

interface SearchReel {
  id: string;
  caption?: string | null;
  thumbnailUrl?: string;
  mediaUrl?: string;
  viewCount?: number;
}

interface SearchAudio {
  name: string;
  postCount: number;
  authorUsername: string;
  coverUrl?: string;
}

interface SearchPlace {
  name: string;
  postCount: number;
  coverUrl?: string;
}

interface SearchHistoryItem {
  id: string;
  query: string;
  type: "user" | "hashtag" | "text" | string;
  user?: SearchUser | null;
  createdAt: string;
}

type ExploreFilter =
  | { kind: "audio"; value: string }
  | { kind: "location"; value: string }
  | null;

type ExploreBlock =
  | {
      kind: "bento";
      key: string;
      tall: ExplorePost;
      smalls: ExplorePost[];
      tallOnRight: boolean;
    }
  | {
      kind: "row";
      key: string;
      items: ExplorePost[];
    };

function buildExploreBlocks(posts: ExplorePost[]): ExploreBlock[] {
  const blocks: ExploreBlock[] = [];
  let blockIdx = 0;
  for (let i = 0; i < posts.length; i += 5) {
    const chunk = posts.slice(i, i + 5);
    if (chunk.length === 5) {
      const reelPos = chunk.findIndex(
        (p) => p.type === "REEL" || p.media?.[0]?.mediaType === "VIDEO"
      );
      const tallIdx = reelPos >= 0 ? reelPos : 0;
      const tall = chunk[tallIdx];
      const smalls = chunk.filter((_, idx) => idx !== tallIdx);
      blocks.push({
        kind: "bento",
        key: `bento-${blockIdx}-${tall.id}`,
        tall,
        smalls,
        tallOnRight: blockIdx % 2 === 0,
      });
      blockIdx++;
    } else if (chunk.length > 0) {
      blocks.push({
        kind: "row",
        key: `row-${i}-${chunk[0].id}`,
        items: chunk,
      });
    }
  }
  return blocks;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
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
  const gap = 1.5;
  const tileSize = (width - gap * 2) / 3;

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchTab, setSearchTab] = useState<SearchTab>("top");
  const [activeFilter, setActiveFilter] = useState<ExploreFilter>(null);

  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [trendingTags, setTrendingTags] = useState<TrendingTag[]>([]);
  const [recentHistory, setRecentHistory] = useState<SearchHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [users, setUsers] = useState<SearchUser[]>([]);
  const [tags, setTags] = useState<SearchTag[]>([]);
  const [reels, setReels] = useState<SearchReel[]>([]);
  const [audioList, setAudioList] = useState<SearchAudio[]>([]);
  const [placesList, setPlacesList] = useState<SearchPlace[]>([]);

  const [searching, setSearching] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadingMoreRef = useRef(false);

  const loadExplore = useCallback(
    async (isRefresh = false, cursor?: string | null) => {
      if (cursor) {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const qs = new URLSearchParams({ limit: "25" });
        if (activeFilter?.kind === "audio") qs.set("audio", activeFilter.value);
        if (activeFilter?.kind === "location") qs.set("location", activeFilter.value);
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
            if (!activeFilter) {
              void setLocalCache("explore_posts", data.posts);
            }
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
    },
    [activeFilter]
  );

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
    if (!activeFilter) {
      getLocalCache<ExplorePost[]>("explore_posts").then((cached) => {
        if (mounted && cached && cached.length > 0) {
          setPosts(cached);
          setInitialLoading(false);
        }
        void loadExplore(false, null);
      });
    } else {
      setInitialLoading(true);
      void loadExplore(false, null);
    }
    return () => {
      mounted = false;
    };
  }, [loadExplore, activeFilter]);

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
      setReels([]);
      setAudioList([]);
      setPlacesList([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{
        users?: SearchUser[];
        hashtags?: SearchTag[];
        reels?: SearchReel[];
        audio?: SearchAudio[];
        places?: SearchPlace[];
      }>(`/api/search?q=${encodeURIComponent(trimmed)}&type=${searchTab}`);
      if (!active) return;
      if (ok) {
        setUsers(Array.isArray(data.users) ? data.users : []);
        setTags(Array.isArray(data.hashtags) ? data.hashtags : []);
        setReels(Array.isArray(data.reels) ? data.reels : []);
        setAudioList(Array.isArray(data.audio) ? data.audio : []);
        setPlacesList(Array.isArray(data.places) ? data.places : []);
      }
      setSearching(false);
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchTab]);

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
    setSearchTab("top");
    Keyboard.dismiss();
  };

  const blocks = useMemo(() => buildExploreBlocks(posts), [posts]);

  const searchTabs: Array<{ id: SearchTab; label: string }> = [
    { id: "top", label: t.tabTop },
    { id: "accounts", label: t.tabAccounts },
    { id: "reels", label: t.tabReels },
    { id: "tags", label: t.tabTags },
    { id: "audio", label: t.tabAudio },
    { id: "places", label: t.tabPlaces },
  ];

  const hasAnySearchResults =
    users.length > 0 ||
    tags.length > 0 ||
    reels.length > 0 ||
    audioList.length > 0 ||
    placesList.length > 0;

  const renderExploreTile = (item: ExplorePost, w: number, h: number) => {
    const firstMedia = item.media?.[0];
    const uri = resolveMediaUrl(firstMedia?.thumbnailUrl || firstMedia?.mediaUrl);
    const isReel = item.type === "REEL" || firstMedia?.mediaType === "VIDEO";
    const isCarousel =
      !isReel && (item.type === "CAROUSEL" || (item.media?.length ?? 0) > 1);

    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.85}
        style={{ position: "relative", width: w, height: h }}
        onPress={() => router.push(`/post/${item.id}`)}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: w, height: h, backgroundColor: theme.secondaryBg }}
          />
        ) : (
          <View
            style={{ width: w, height: h, backgroundColor: theme.secondaryBg }}
          />
        )}
        {(isReel || isCarousel) && (
          <View pointerEvents="none" style={styles.tileBadge}>
            <Ionicons
              name={isReel ? "film" : "copy"}
              size={15}
              color="#ffffff"
              style={styles.tileBadgeIcon}
            />
          </View>
        )}
        {isReel && (
          <View pointerEvents="none" style={styles.reelViewsBadge}>
            <Ionicons name="play" size={11} color="#ffffff" />
            <Text style={styles.reelViewsText}>
              {formatCompactCount(item.viewCount ?? 0)}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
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
        <View style={{ flex: 1 }}>
          {/* 6 Category Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, borderBottomWidth: 0.5, borderBottomColor: theme.border }}
            contentContainerStyle={styles.searchTabStrip}
          >
            {searchTabs.map((tab) => {
              const active = searchTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setSearchTab(tab.id)}
                  style={[
                    styles.searchTabBtn,
                    active && { borderBottomWidth: 2, borderBottomColor: theme.text },
                  ]}
                >
                  <Text
                    style={[
                      styles.searchTabText,
                      { color: active ? theme.text : theme.secondaryText },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {searching ? (
            <View style={{ paddingTop: 48, alignItems: "center" }}>
              <ActivityIndicator size="small" color={theme.secondaryText} />
            </View>
          ) : !hasAnySearchResults ? (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noResults}</Text>
            </View>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: bottomPad, paddingTop: 6 }}
            >
              {/* Accounts */}
              {(searchTab === "top" || searchTab === "accounts") &&
                users.map((item) => {
                  const uri = resolveMediaUrl(item.avatarUrl);
                  return (
                    <TouchableOpacity
                      key={item.id}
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
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Text style={[styles.username, { color: theme.text }]}>
                            {item.username}
                          </Text>
                          {item.isVerified && (
                            <Ionicons name="checkmark-circle" size={14} color="#0095f6" />
                          )}
                        </View>
                        <Text style={{ color: theme.secondaryText, fontSize: 13 }}>
                          {item.fullName}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}

              {/* Reels */}
              {(searchTab === "top" || searchTab === "reels") && reels.length > 0 && (
                <View style={{ marginVertical: 6 }}>
                  {searchTab === "top" && (
                    <Text style={[styles.sectionLabel, { color: theme.secondaryText }]}>
                      {t.tabReels}
                    </Text>
                  )}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
                    {reels.map((r) => {
                      const uri = resolveMediaUrl(r.thumbnailUrl || r.mediaUrl);
                      const rHeight = Math.round(tileSize * 1.65);
                      return (
                        <TouchableOpacity
                          key={r.id}
                          style={{ position: "relative", width: tileSize, height: rHeight }}
                          onPress={() => router.push(`/post/${r.id}`)}
                        >
                          {uri ? (
                            <Image
                              source={{ uri }}
                              style={{
                                width: tileSize,
                                height: rHeight,
                                backgroundColor: theme.secondaryBg,
                              }}
                            />
                          ) : (
                            <View
                              style={{
                                width: tileSize,
                                height: rHeight,
                                backgroundColor: theme.secondaryBg,
                              }}
                            />
                          )}
                          <View pointerEvents="none" style={styles.tileBadge}>
                            <Ionicons name="film" size={14} color="#ffffff" />
                          </View>
                          <View pointerEvents="none" style={styles.reelViewsBadge}>
                            <Ionicons name="play" size={11} color="#ffffff" />
                            <Text style={styles.reelViewsText}>
                              {formatCompactCount(r.viewCount ?? 0)}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Hashtags */}
              {(searchTab === "top" || searchTab === "tags") &&
                tags.map((tg) => (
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

              {/* Audio */}
              {(searchTab === "top" || searchTab === "audio") &&
                audioList.map((a) => (
                  <TouchableOpacity
                    key={a.name}
                    style={styles.userRow}
                    onPress={() => {
                      setActiveFilter({ kind: "audio", value: a.name });
                      handleCancelSearch();
                    }}
                  >
                    <View
                      style={[
                        styles.audioThumb,
                        {
                          backgroundColor: theme.secondaryBg,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Ionicons name="musical-notes" size={20} color={theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                        {a.name}
                      </Text>
                      <Text style={{ color: theme.secondaryText, fontSize: 12 }} numberOfLines={1}>
                        {a.authorUsername} · {a.postCount} {t.posts}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}

              {/* Places */}
              {(searchTab === "top" || searchTab === "places") &&
                placesList.map((pl) => (
                  <TouchableOpacity
                    key={pl.name}
                    style={styles.userRow}
                    onPress={() => {
                      setActiveFilter({ kind: "location", value: pl.name });
                      handleCancelSearch();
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
                      <Ionicons name="location-outline" size={20} color={theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                        {pl.name}
                      </Text>
                      <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                        {pl.postCount} {t.posts}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
            </ScrollView>
          )}
        </View>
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
          data={blocks}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          keyExtractor={(b) => b.key}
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
            <View>
              {activeFilter && (
                <View style={styles.activeFilterBar}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                    <Ionicons
                      name={activeFilter.kind === "audio" ? "musical-notes" : "location-outline"}
                      size={16}
                      color={theme.text}
                    />
                    <Text
                      style={[styles.activeFilterText, { color: theme.text }]}
                      numberOfLines={1}
                    >
                      {activeFilter.value}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setActiveFilter(null)}
                    style={[styles.clearFilterBtn, { backgroundColor: theme.secondaryBg }]}
                  >
                    <Ionicons name="close" size={13} color={theme.text} />
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: "600" }}>
                      {t.clearFilter}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              {trendingTags.length > 0 && (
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
              )}
            </View>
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
          renderItem={({ item: block }) => {
            if (block.kind === "row") {
              return (
                <View style={{ flexDirection: "row", gap, marginBottom: gap }}>
                  {block.items.map((p) => renderExploreTile(p, tileSize, tileSize))}
                </View>
              );
            }

            const tallHeight = tileSize * 2 + gap;
            const smallsCol = (
              <View style={{ width: tileSize * 2 + gap, gap }}>
                <View style={{ flexDirection: "row", gap }}>
                  {renderExploreTile(block.smalls[0], tileSize, tileSize)}
                  {renderExploreTile(block.smalls[1], tileSize, tileSize)}
                </View>
                <View style={{ flexDirection: "row", gap }}>
                  {renderExploreTile(block.smalls[2], tileSize, tileSize)}
                  {renderExploreTile(block.smalls[3], tileSize, tileSize)}
                </View>
              </View>
            );
            const tallCol = renderExploreTile(block.tall, tileSize, tallHeight);

            return (
              <View style={{ flexDirection: "row", gap, marginBottom: gap }}>
                {block.tallOnRight ? (
                  <>
                    {smallsCol}
                    {tallCol}
                  </>
                ) : (
                  <>
                    {tallCol}
                    {smallsCol}
                  </>
                )}
              </View>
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
  searchTabStrip: {
    paddingHorizontal: 12,
    gap: 6,
  },
  searchTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchTabText: {
    fontSize: 14,
    fontWeight: "600",
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  activeFilterBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 10,
  },
  activeFilterText: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  clearFilterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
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
  audioThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 0.5,
    justifyContent: "center",
    alignItems: "center",
  },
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
  reelViewsBadge: {
    position: "absolute",
    left: 6,
    bottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  reelViewsText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  skeletonRow: { flexDirection: "row" },
  skeletonTile: { flex: 1, aspectRatio: 1, borderWidth: 0.5 },
  empty: { paddingTop: 100, alignItems: "center" },
});
