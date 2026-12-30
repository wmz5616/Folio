import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  SectionList,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
  Animated,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale, MobileMessages } from "@/lib/i18n";

type NotifFilter =
  | "all"
  | "following"
  | "likes"
  | "comments"
  | "follows"
  | "tags"
  | "verified";

type TimeBucket = "today" | "yesterday" | "thisWeek" | "thisMonth" | "earlier";

interface FollowReq {
  id: string;
  requester: { id: string; username: string; fullName: string; avatarUrl: string };
}

interface PendingTagReq {
  id: string;
  postId: string;
  role: "TAG" | "COLLABORATOR";
  createdAt: string;
  author: { id: string; username: string; fullName: string; avatarUrl: string };
  thumbnailUrl?: string | null;
}

interface NotifActor {
  id?: string;
  username: string;
  avatarUrl: string;
  isVerified?: boolean;
  isFollowing?: boolean;
  isRequested?: boolean;
}

interface NotifItem {
  id: string;
  type: string;
  isRead?: boolean;
  createdAt?: string;
  actor: NotifActor;
  post?: { id: string; thumbnailUrl?: string | null } | null;
  comment?: { id: string; content?: string } | null;
}

interface AggregatedNotif {
  key: string;
  primary: NotifItem;
  actors: NotifActor[];
  count: number;
  isRead: boolean;
  latestCreatedAt?: string;
}

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    filterAll: string;
    filterFollowing: string;
    filterLikes: string;
    filterComments: string;
    filterFollows: string;
    filterTags: string;
    filterVerified: string;
    approveOrIgnore: string;
    today: string;
    yesterday: string;
    thisWeek: string;
    thisMonth: string;
    earlier: string;
    andSingle: string;
    andOthers: string;
  }
> = {
  "zh-CN": {
    filterAll: "全部",
    filterFollowing: "已关注",
    filterLikes: "赞",
    filterComments: "评论",
    filterFollows: "关注",
    filterTags: "提及",
    filterVerified: "已验证",
    approveOrIgnore: "批准或忽略请求",
    today: "今天",
    yesterday: "昨天",
    thisWeek: "本周",
    thisMonth: "本月",
    earlier: "更早",
    andSingle: "和",
    andOthers: "和其他 {count} 位用户",
  },
  "zh-TW": {
    filterAll: "全部",
    filterFollowing: "追蹤中",
    filterLikes: "讚",
    filterComments: "留言",
    filterFollows: "追蹤",
    filterTags: "標註",
    filterVerified: "已驗證",
    approveOrIgnore: "批准或忽略要求",
    today: "今天",
    yesterday: "昨天",
    thisWeek: "本週",
    thisMonth: "本月",
    earlier: "較早",
    andSingle: "和",
    andOthers: "和其他 {count} 人",
  },
  en: {
    filterAll: "All",
    filterFollowing: "Following",
    filterLikes: "Likes",
    filterComments: "Comments",
    filterFollows: "Follows",
    filterTags: "Tags",
    filterVerified: "Verified",
    approveOrIgnore: "Approve or ignore requests",
    today: "Today",
    yesterday: "Yesterday",
    thisWeek: "This Week",
    thisMonth: "This Month",
    earlier: "Earlier",
    andSingle: "and",
    andOthers: "and {count} others",
  },
  ja: {
    filterAll: "すべて",
    filterFollowing: "フォロー中",
    filterLikes: "いいね",
    filterComments: "コメント",
    filterFollows: "フォロー",
    filterTags: "タグ",
    filterVerified: "認証済み",
    approveOrIgnore: "リクエストを承認または無視",
    today: "今日",
    yesterday: "昨日",
    thisWeek: "今週",
    thisMonth: "今月",
    earlier: "以前",
    andSingle: "と",
    andOthers: "、他{count}人",
  },
  ko: {
    filterAll: "전체",
    filterFollowing: "팔로잉",
    filterLikes: "좋아요",
    filterComments: "댓글",
    filterFollows: "팔로우",
    filterTags: "태그",
    filterVerified: "인증됨",
    approveOrIgnore: "요청 수락 또는 무시",
    today: "오늘",
    yesterday: "어제",
    thisWeek: "이번 주",
    thisMonth: "이번 달",
    earlier: "이전 활동",
    andSingle: "님과",
    andOthers: "님 외 {count}명",
  },
};

const BUCKET_ORDER: TimeBucket[] = [
  "today",
  "yesterday",
  "thisWeek",
  "thisMonth",
  "earlier",
];

function getTimeBucket(iso?: string): TimeBucket {
  if (!iso) return "earlier";
  const now = new Date();
  const ts = new Date(iso).getTime();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const dayMs = 24 * 3600 * 1000;
  if (ts >= startOfToday) return "today";
  if (ts >= startOfToday - dayMs) return "yesterday";
  if (ts >= startOfToday - 7 * dayMs) return "thisWeek";
  if (ts >= startOfToday - 30 * dayMs) return "thisMonth";
  return "earlier";
}

function formatShortTime(iso?: string): string {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${Math.max(1, diffSec)}s`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const d = Math.floor(hr / 24);
  if (d < 7) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

function getNotificationLabel(type: string, t: MobileMessages): string {
  switch (type) {
    case "LIKE":
      return t.notifLike;
    case "COMMENT":
      return t.notifComment;
    case "REPLY":
      return t.notifReply;
    case "COMMENT_LIKE":
      return t.notifCommentLike;
    case "FOLLOW":
      return t.notifFollow;
    case "STORY_LIKE":
      return t.notifStoryLike;
    case "MENTION":
      return t.notifMention;
    default:
      return t.notifDefault;
  }
}

function NotificationsSkeleton() {
  const { theme } = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ opacity: pulse, paddingHorizontal: 16, paddingTop: 12 }}>
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <View key={idx} style={styles.skeletonRow}>
          <View style={[styles.skeletonAvatar, { backgroundColor: theme.secondaryBg }]} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={[styles.skeletonLineLg, { backgroundColor: theme.secondaryBg }]} />
            <View style={[styles.skeletonLineSm, { backgroundColor: theme.secondaryBg }]} />
          </View>
          <View style={[styles.skeletonThumb, { backgroundColor: theme.secondaryBg }]} />
        </View>
      ))}
    </Animated.View>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { theme, t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();

  const [filter, setFilter] = useState<NotifFilter>("all");
  const [requests, setRequests] = useState<FollowReq[]>([]);
  const [pendingTags, setPendingTags] = useState<PendingTagReq[]>([]);
  const [requestsExpanded, setRequestsExpanded] = useState(true);
  const [notifications, setNotifications] = useState<NotifItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [followBusy, setFollowBusy] = useState<Record<string, boolean>>({});

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [nRes, rRes, tRes] = await Promise.all([
        apiFetch<{ notifications?: NotifItem[] }>("/api/notifications"),
        apiFetch<{ requests?: FollowReq[] }>("/api/users/follow-requests"),
        apiFetch<{ pending?: PendingTagReq[] }>("/api/tags/pending"),
      ]);
      if (nRes.ok && Array.isArray(nRes.data.notifications)) {
        setNotifications(nRes.data.notifications);
        apiFetch("/api/notifications", { method: "POST" }).catch(() => {});
      }
      if (rRes.ok && Array.isArray(rRes.data.requests)) {
        setRequests(rRes.data.requests);
      }
      if (tRes.ok && Array.isArray(tRes.data.pending)) {
        setPendingTags(tRes.data.pending);
      }
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const handleRequest = async (reqItem: FollowReq, action: "accept" | "reject") => {
    setRequests((prev) => prev.filter((r) => r.id !== reqItem.id));
    const { ok, data } = await apiFetch<{ error?: string }>(
      `/api/users/follow-requests/${reqItem.id}`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      }
    );
    if (!ok) {
      setRequests((prev) => [reqItem, ...prev]);
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const handlePendingTag = async (
    item: PendingTagReq,
    action: "approve" | "reject"
  ) => {
    setPendingTags((prev) => prev.filter((p) => p.id !== item.id));
    const { ok, data } = await apiFetch<{ error?: string }>(
      `/api/posts/${encodeURIComponent(item.postId)}/tags`,
      {
        method: "PATCH",
        body: JSON.stringify({ action, role: item.role }),
      }
    );
    if (!ok) {
      setPendingTags((prev) => [item, ...prev]);
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const handleToggleFollow = async (username: string) => {
    if (!username || followBusy[username]) return;
    setFollowBusy((prev) => ({ ...prev, [username]: true }));
    try {
      const { ok, data } = await apiFetch<{
        isFollowing?: boolean;
        isRequested?: boolean;
        error?: string;
      }>(`/api/users/${encodeURIComponent(username)}/follow`, {
        method: "POST",
      });
      if (ok) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.actor?.username === username
              ? {
                  ...n,
                  actor: {
                    ...n.actor,
                    isFollowing: Boolean(data.isFollowing),
                    isRequested: Boolean(data.isRequested),
                  },
                }
              : n
          )
        );
      } else {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
      }
    } finally {
      setFollowBusy((prev) => ({ ...prev, [username]: false }));
    }
  };

  const sections = useMemo(() => {
    const filtered = notifications.filter((n) => {
      if (filter === "following") return Boolean(n.actor?.isFollowing);
      if (filter === "likes") {
        return n.type === "LIKE" || n.type === "COMMENT_LIKE" || n.type === "STORY_LIKE";
      }
      if (filter === "comments") {
        return n.type === "COMMENT" || n.type === "REPLY";
      }
      if (filter === "follows") return n.type === "FOLLOW";
      if (filter === "tags") return n.type === "MENTION";
      if (filter === "verified") return Boolean(n.actor?.isVerified);
      return true;
    });

    const buckets = new Map<TimeBucket, NotifItem[]>();
    for (const b of BUCKET_ORDER) buckets.set(b, []);
    for (const n of filtered) {
      buckets.get(getTimeBucket(n.createdAt))!.push(n);
    }

    const bucketTitleMap: Record<TimeBucket, string> = {
      today: l.today,
      yesterday: l.yesterday,
      thisWeek: l.thisWeek,
      thisMonth: l.thisMonth,
      earlier: l.earlier,
    };

    const result: Array<{ title: string; bucket: TimeBucket; data: AggregatedNotif[] }> = [];

    for (const bucket of BUCKET_ORDER) {
      const rows = buckets.get(bucket)!;
      if (rows.length === 0) continue;

      const entries: AggregatedNotif[] = [];
      const aggMap = new Map<string, AggregatedNotif>();

      for (const n of rows) {
        const aggKey =
          n.type === "LIKE" && n.post?.id
            ? `LIKE:${n.post.id}`
            : n.type === "COMMENT_LIKE" && n.comment?.id
            ? `COMMENT_LIKE:${n.comment.id}`
            : n.type === "STORY_LIKE"
            ? `STORY_LIKE:${n.post?.id || "story"}`
            : null;

        if (!aggKey) {
          entries.push({
            key: n.id,
            primary: n,
            actors: [n.actor],
            count: 1,
            isRead: Boolean(n.isRead),
            latestCreatedAt: n.createdAt,
          });
          continue;
        }

        const existing = aggMap.get(aggKey);
        if (!existing) {
          const entry: AggregatedNotif = {
            key: `${bucket}:${aggKey}`,
            primary: n,
            actors: [n.actor],
            count: 1,
            isRead: Boolean(n.isRead),
            latestCreatedAt: n.createdAt,
          };
          aggMap.set(aggKey, entry);
          entries.push(entry);
        } else {
          if (!n.isRead) existing.isRead = false;
          const actorKey = n.actor.id || n.actor.username;
          if (!existing.actors.some((a) => (a.id || a.username) === actorKey)) {
            existing.actors.push(n.actor);
            existing.count = existing.actors.length;
          }
        }
      }

      if (entries.length > 0) {
        result.push({ title: bucketTitleMap[bucket], bucket, data: entries });
      }
    }

    return result;
  }, [notifications, filter, l]);

  const filterPills: Array<{ key: NotifFilter; label: string }> = [
    { key: "all", label: l.filterAll },
    { key: "following", label: l.filterFollowing },
    { key: "likes", label: l.filterLikes },
    { key: "comments", label: l.filterComments },
    { key: "follows", label: l.filterFollows },
    { key: "tags", label: l.filterTags },
    { key: "verified", label: l.filterVerified },
  ];

  const renderHeader = () => (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.filterBar, { borderBottomColor: theme.border }]}
      >
        {filterPills.map((pill) => {
          const active = filter === pill.key;
          return (
            <TouchableOpacity
              key={pill.key}
              onPress={() => setFilter(pill.key)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: active ? theme.text : theme.secondaryBg,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? theme.bg : theme.text,
                  fontSize: 13,
                  fontWeight: "600",
                }}
              >
                {pill.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {pendingTags.length > 0 && (
        <View style={[styles.reqSection, { borderBottomColor: theme.border }]}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, paddingHorizontal: 16, paddingVertical: 8 },
            ]}
          >
            {locale.startsWith("zh")
              ? `标记与协作审批 (${pendingTags.length})`
              : `Tag & Collab Requests (${pendingTags.length})`}
          </Text>
          {pendingTags.map((item) => {
            const uri = resolveMediaUrl(item.author.avatarUrl);
            return (
              <View key={item.id} style={styles.row}>
                <TouchableOpacity
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}
                  onPress={() => router.push(`/post/${item.postId}`)}
                >
                  {uri ? (
                    <Image source={{ uri }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontSize: 13 }} numberOfLines={2}>
                      <Text style={{ fontWeight: "700" }}>{item.author.username} </Text>
                      {item.role === "COLLABORATOR"
                        ? locale.startsWith("zh")
                          ? "邀请你成为协作者"
                          : "invited you to collaborate"
                        : locale.startsWith("zh")
                        ? "在帖子中标记了你"
                        : "tagged you in a post"}
                    </Text>
                  </View>
                </TouchableOpacity>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <TouchableOpacity
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: theme.primaryButton,
                    }}
                    onPress={() => void handlePendingTag(item, "approve")}
                  >
                    <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>
                      {t.confirm}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: theme.secondaryBg,
                    }}
                    onPress={() => void handlePendingTag(item, "reject")}
                  >
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: "600" }}>
                      {t.cancel}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {requests.length > 0 && (
        <View style={[styles.reqSection, { borderBottomColor: theme.border }]}>
          <TouchableOpacity
            style={styles.reqBanner}
            onPress={() => setRequestsExpanded((v) => !v)}
            activeOpacity={0.75}
          >
            <View style={styles.reqAvatarStack}>
              {resolveMediaUrl(requests[0]?.requester?.avatarUrl) ? (
                <Image
                  source={{ uri: resolveMediaUrl(requests[0].requester.avatarUrl) }}
                  style={styles.avatar}
                />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
              )}
              <View
                style={[
                  styles.reqCountBadge,
                  { backgroundColor: theme.danger, borderColor: theme.bg },
                ]}
              >
                <Text style={styles.reqCountText}>{requests.length}</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {t.followRequests}
              </Text>
              <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                {l.approveOrIgnore}
              </Text>
            </View>
            <Ionicons
              name={requestsExpanded ? "chevron-up" : "chevron-down"}
              size={20}
              color={theme.secondaryText}
            />
          </TouchableOpacity>

          {requestsExpanded &&
            requests.map((r) => {
              const uri = resolveMediaUrl(r.requester?.avatarUrl);
              return (
                <View key={r.id} style={styles.row}>
                  <TouchableOpacity
                    style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}
                    onPress={() =>
                      r.requester?.username &&
                      router.push(`/user/${encodeURIComponent(r.requester.username)}`)
                    }
                  >
                    {uri ? (
                      <Image source={{ uri }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                        {r.requester?.username || ""}
                      </Text>
                      <Text
                        style={{ color: theme.secondaryText, fontSize: 12 }}
                        numberOfLines={1}
                      >
                        {r.requester?.fullName || ""}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.primaryButton }]}
                    onPress={() => handleRequest(r, "accept")}
                  >
                    <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>
                      {t.confirm}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.secondaryBg }]}
                    onPress={() => handleRequest(r, "reject")}
                  >
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: "600" }}>
                      {t.reject}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen options={{ title: t.notifications }} />
      <SectionList
        sections={initialLoading ? [] : sections}
        stickySectionHeadersEnabled={false}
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
        keyExtractor={(entry) => entry.key}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          initialLoading ? (
            <NotificationsSkeleton />
          ) : (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noNotifications}</Text>
            </View>
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.bucketHeader}>
            <Text style={[styles.bucketTitle, { color: theme.text }]}>{section.title}</Text>
          </View>
        )}
        renderItem={({ item: entry }) => {
          const item = entry.primary;
          const first = entry.actors[0];
          const second = entry.actors[1];
          const isAggregated = entry.count >= 2 && Boolean(second);
          const firstUri = resolveMediaUrl(first?.avatarUrl);
          const secondUri = resolveMediaUrl(second?.avatarUrl);
          const actorName = first?.username || "";
          const postThumb = resolveMediaUrl(item.post?.thumbnailUrl);
          const isFollowNotif = item.type === "FOLLOW";
          const isFollowing = Boolean(first?.isFollowing);
          const isRequested = Boolean(first?.isRequested);
          const shortTime = formatShortTime(entry.latestCreatedAt);

          return (
            <TouchableOpacity
              style={styles.row}
              onPress={() =>
                item.post?.id
                  ? router.push(`/post/${item.post.id}`)
                  : actorName
                  ? router.push(`/user/${encodeURIComponent(actorName)}`)
                  : undefined
              }
            >
              {isAggregated && second ? (
                <View style={styles.stackedAvatarWrap}>
                  {secondUri ? (
                    <Image source={{ uri: secondUri }} style={styles.stackedAvatarBack} />
                  ) : (
                    <View
                      style={[
                        styles.stackedAvatarBack,
                        { backgroundColor: theme.secondaryBg },
                      ]}
                    />
                  )}
                  {firstUri ? (
                    <Image
                      source={{ uri: firstUri }}
                      style={[styles.stackedAvatarFront, { borderColor: theme.bg }]}
                    />
                  ) : (
                    <View
                      style={[
                        styles.stackedAvatarFront,
                        { backgroundColor: theme.secondaryBg, borderColor: theme.bg },
                      ]}
                    />
                  )}
                </View>
              ) : firstUri ? (
                <Image source={{ uri: firstUri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
              )}

              <Text style={{ flex: 1, color: theme.text, fontSize: 14, lineHeight: 19 }}>
                <Text style={{ fontWeight: "700" }}>{actorName}</Text>
                {first?.isVerified ? (
                  <Text style={{ color: "#0095f6" }}> ✓</Text>
                ) : null}
                {entry.count === 2 && second ? (
                  <>
                    <Text>{` ${l.andSingle} `}</Text>
                    <Text style={{ fontWeight: "700" }}>{second.username}</Text>
                    <Text> </Text>
                  </>
                ) : entry.count >= 3 && second ? (
                  <>
                    <Text>、</Text>
                    <Text style={{ fontWeight: "700" }}>{second.username}</Text>
                    <Text>{` ${l.andOthers.replace("{count}", String(entry.count - 2))} `}</Text>
                  </>
                ) : (
                  <Text> </Text>
                )}
                {getNotificationLabel(item.type, t)}
                {shortTime ? (
                  <Text style={{ color: theme.secondaryText }}>{` ${shortTime}`}</Text>
                ) : null}
              </Text>

              {isFollowNotif && actorName ? (
                <TouchableOpacity
                  disabled={Boolean(followBusy[actorName])}
                  onPress={() => handleToggleFollow(actorName)}
                  style={[
                    styles.followBtn,
                    {
                      backgroundColor:
                        isFollowing || isRequested ? theme.secondaryBg : theme.primaryButton,
                      opacity: followBusy[actorName] ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: isFollowing || isRequested ? theme.text : "#fff",
                      fontSize: 12,
                      fontWeight: "600",
                    }}
                  >
                    {isFollowing ? t.following : isRequested ? t.requested : t.follow}
                  </Text>
                </TouchableOpacity>
              ) : postThumb ? (
                <Image source={{ uri: postThumb }} style={styles.postThumb} />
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
  filterBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 0.5,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
  },
  reqSection: { paddingVertical: 6, borderBottomWidth: 0.5 },
  reqBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  reqAvatarStack: {
    position: "relative",
  },
  reqCountBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  reqCountText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },
  bucketHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  bucketTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  stackedAvatarWrap: {
    width: 44,
    height: 44,
    position: "relative",
  },
  stackedAvatarBack: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  stackedAvatarFront: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
  },
  postThumb: { width: 42, height: 42, borderRadius: 6 },
  username: { fontSize: 14, fontWeight: "600" },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  followBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  skeletonAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  skeletonLineLg: {
    width: "75%",
    height: 12,
    borderRadius: 6,
  },
  skeletonLineSm: {
    width: "45%",
    height: 10,
    borderRadius: 5,
  },
  skeletonThumb: {
    width: 42,
    height: 42,
    borderRadius: 6,
  },
  empty: { paddingTop: 100, alignItems: "center" },
});
