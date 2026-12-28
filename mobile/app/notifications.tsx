import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale, MobileMessages } from "@/lib/i18n";

type NotifFilter = "all" | "likes" | "comments" | "follows";

interface FollowReq {
  id: string;
  requester: { id: string; username: string; fullName: string; avatarUrl: string };
}

interface NotifItem {
  id: string;
  type: string;
  actor: {
    id?: string;
    username: string;
    avatarUrl: string;
    isFollowing?: boolean;
    isRequested?: boolean;
  };
  post?: { id: string; thumbnailUrl?: string | null } | null;
}

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    filterAll: string;
    filterLikes: string;
    filterComments: string;
    filterFollows: string;
    approveOrIgnore: string;
  }
> = {
  "zh-CN": {
    filterAll: "全部",
    filterLikes: "赞",
    filterComments: "评论",
    filterFollows: "关注",
    approveOrIgnore: "批准或忽略请求",
  },
  "zh-TW": {
    filterAll: "全部",
    filterLikes: "讚",
    filterComments: "留言",
    filterFollows: "追蹤",
    approveOrIgnore: "批准或忽略要求",
  },
  en: {
    filterAll: "All",
    filterLikes: "Likes",
    filterComments: "Comments",
    filterFollows: "Follows",
    approveOrIgnore: "Approve or ignore requests",
  },
  ja: {
    filterAll: "すべて",
    filterLikes: "いいね",
    filterComments: "コメント",
    filterFollows: "フォロー",
    approveOrIgnore: "リクエストを承認または無視",
  },
  ko: {
    filterAll: "전체",
    filterLikes: "좋아요",
    filterComments: "댓글",
    filterFollows: "팔로우",
    approveOrIgnore: "요청 수락 또는 무시",
  },
};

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

export default function NotificationsScreen() {
  const router = useRouter();
  const { theme, t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();

  const [filter, setFilter] = useState<NotifFilter>("all");
  const [requests, setRequests] = useState<FollowReq[]>([]);
  const [requestsExpanded, setRequestsExpanded] = useState(true);
  const [notifications, setNotifications] = useState<NotifItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [followBusy, setFollowBusy] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nRes, rRes] = await Promise.all([
        apiFetch<{ notifications?: NotifItem[] }>("/api/notifications"),
        apiFetch<{ requests?: FollowReq[] }>("/api/users/follow-requests"),
      ]);
      if (nRes.ok && Array.isArray(nRes.data.notifications)) {
        setNotifications(nRes.data.notifications);
        apiFetch("/api/notifications", { method: "POST" }).catch(() => {});
      }
      if (rRes.ok && Array.isArray(rRes.data.requests)) {
        setRequests(rRes.data.requests);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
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

  const filteredNotifications = useMemo(() => {
    if (filter === "all") return notifications;
    if (filter === "likes") {
      return notifications.filter(
        (n) => n.type === "LIKE" || n.type === "COMMENT_LIKE" || n.type === "STORY_LIKE"
      );
    }
    if (filter === "comments") {
      return notifications.filter(
        (n) => n.type === "COMMENT" || n.type === "REPLY" || n.type === "MENTION"
      );
    }
    return notifications.filter((n) => n.type === "FOLLOW");
  }, [notifications, filter]);

  const filterPills: Array<{ key: NotifFilter; label: string }> = [
    { key: "all", label: l.filterAll },
    { key: "likes", label: l.filterLikes },
    { key: "comments", label: l.filterComments },
    { key: "follows", label: l.filterFollows },
  ];

  const renderHeader = () => (
    <View>
      {/* Horizontal Filter Pills */}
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

      {/* Follow Requests Banner & Expandable Section */}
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
              <View style={[styles.reqCountBadge, { backgroundColor: theme.danger, borderColor: theme.bg }]}>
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
      <FlatList
        data={filteredNotifications}
        contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={load}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        keyExtractor={(n) => n.id}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          !refreshing ? (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noNotifications}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const uri = resolveMediaUrl(item.actor?.avatarUrl);
          const actorName = item.actor?.username || "";
          const postThumb = resolveMediaUrl(item.post?.thumbnailUrl);
          const isFollowNotif = item.type === "FOLLOW";
          const isFollowing = Boolean(item.actor?.isFollowing);
          const isRequested = Boolean(item.actor?.isRequested);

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
              {uri ? (
                <Image source={{ uri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
              )}
              <Text style={{ flex: 1, color: theme.text, fontSize: 14 }}>
                <Text style={{ fontWeight: "700" }}>{actorName} </Text>
                {getNotificationLabel(item.type, t)}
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
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  postThumb: { width: 42, height: 42, borderRadius: 6 },
  username: { fontSize: 14, fontWeight: "600" },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  followBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 },
  empty: { paddingTop: 100, alignItems: "center" },
});
