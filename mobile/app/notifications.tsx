import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";
import type { MobileMessages } from "@/lib/i18n";

interface FollowReq {
  id: string;
  requester: { id: string; username: string; fullName: string; avatarUrl: string };
}

interface NotifItem {
  id: string;
  type: string;
  actor: { username: string; avatarUrl: string };
  post?: { id: string } | null;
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

export default function NotificationsScreen() {
  const router = useRouter();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [requests, setRequests] = useState<FollowReq[]>([]);
  const [notifications, setNotifications] = useState<NotifItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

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

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen options={{ title: t.notifications }} />
      <FlatList
        data={notifications}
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
        ListHeaderComponent={
          requests.length > 0 ? (
            <View style={[styles.reqSection, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {t.followRequests} ({requests.length})
              </Text>
              {requests.map((r) => {
                const uri = resolveMediaUrl(r.requester?.avatarUrl);
                return (
                  <View key={r.id} style={styles.row}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.username, { color: theme.text }]}>
                        {r.requester?.username || ""}
                      </Text>
                      <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                        {r.requester?.fullName || ""}
                      </Text>
                    </View>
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
          ) : null
        }
        ListEmptyComponent={
          requests.length === 0 && !refreshing ? (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noNotifications}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const uri = resolveMediaUrl(item.actor?.avatarUrl);
          const actorName = item.actor?.username || "";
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
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  reqSection: { paddingVertical: 8, borderBottomWidth: 0.5 },
  sectionTitle: { fontSize: 15, fontWeight: "700", paddingHorizontal: 16, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  username: { fontSize: 14, fontWeight: "600" },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  empty: { paddingTop: 100, alignItems: "center" },
});
