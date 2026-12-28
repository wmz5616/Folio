import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string;
  isPrivate: boolean;
  isPrivateRestricted?: boolean;
  isSelf: boolean;
  isFollowing: boolean;
  isRequested?: boolean;
  postCount: number;
  followerCount: number;
  followingCount: number;
}

interface GridPost {
  id: string;
  media?: Array<{ mediaUrl: string; thumbnailUrl?: string | null }>;
}

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<GridPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!username) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      try {
        const { ok, data } = await apiFetch<{ profile?: UserProfile; posts?: GridPost[] }>(
          `/api/users/${encodeURIComponent(username)}`
        );
        if (ok) {
          if (data.profile) setProfile(data.profile);
          if (Array.isArray(data.posts)) setPosts(data.posts);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [username]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const toggleFollow = async () => {
    if (!profile) return;
    const { ok, data } = await apiFetch<{
      isFollowing: boolean;
      isRequested?: boolean;
      followerCount: number;
      error?: string;
    }>(`/api/users/${encodeURIComponent(profile.username)}/follow`, { method: "POST" });
    if (ok) {
      setProfile((p) =>
        p
          ? {
              ...p,
              isFollowing: data.isFollowing,
              isRequested: Boolean(data.isRequested),
              followerCount: data.followerCount,
            }
          : null
      );
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const openDirectChat = async () => {
    if (!profile) return;
    const { ok, data } = await apiFetch<{
      conversationId?: string;
      conversation?: { id: string };
      error?: string;
    }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ targetUserId: profile.id }),
    });
    const convId = data.conversationId || data.conversation?.id;
    if (ok && convId) {
      router.push(`/chat/${convId}`);
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const avatarUri = resolveMediaUrl(profile?.avatarUrl);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen options={{ title: profile?.username || username || "" }} />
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
          profile ? (
            <View style={[styles.header, { borderBottomColor: theme.border }]}>
              <View style={styles.topRow}>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                )}
                <View style={styles.stats}>
                  <View style={styles.statItem}>
                    <Text style={[styles.statNum, { color: theme.text }]}>{profile.postCount}</Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>{t.posts}</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={[styles.statNum, { color: theme.text }]}>{profile.followerCount}</Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>{t.followers}</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={[styles.statNum, { color: theme.text }]}>{profile.followingCount}</Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>{t.followingCount}</Text>
                  </View>
                </View>
              </View>

              <Text style={[styles.fullName, { color: theme.text }]}>{profile.fullName}</Text>
              {profile.bio ? <Text style={[styles.bio, { color: theme.text }]}>{profile.bio}</Text> : null}

              {!profile.isSelf && (
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[
                      styles.btn,
                      {
                        backgroundColor:
                          profile.isFollowing || profile.isRequested
                            ? theme.secondaryBg
                            : theme.primaryButton,
                      },
                    ]}
                    onPress={toggleFollow}
                  >
                    <Text
                      style={{
                        color: profile.isFollowing || profile.isRequested ? theme.text : "#fff",
                        fontWeight: "600",
                        fontSize: 14,
                      }}
                    >
                      {profile.isFollowing
                        ? t.following
                        : profile.isRequested
                        ? t.requested
                        : t.follow}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: theme.secondaryBg }]}
                    onPress={openDirectChat}
                  >
                    <Text style={{ color: theme.text, fontWeight: "600", fontSize: 14 }}>
                      {t.messageBtn}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : null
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
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingTop: 64, alignItems: "center" }}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : profile?.isPrivateRestricted ? (
            <View style={{ paddingTop: 64, alignItems: "center", gap: 10, paddingHorizontal: 28 }}>
              <Ionicons name="lock-closed-outline" size={40} color={theme.secondaryText} />
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: "700" }}>
                {t.privateAccount}
              </Text>
            </View>
          ) : (
            <View style={{ paddingTop: 64, alignItems: "center" }}>
              <Text style={{ color: theme.secondaryText }}>{t.noPosts}</Text>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 16, borderBottomWidth: 0.5 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatar: { width: 82, height: 82, borderRadius: 41 },
  stats: { flexDirection: "row", gap: 22, marginRight: 8 },
  statItem: { alignItems: "center" },
  statNum: { fontSize: 17, fontWeight: "700" },
  statLabel: { fontSize: 13, marginTop: 2 },
  fullName: { fontSize: 15, fontWeight: "600", marginTop: 12 },
  bio: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: { flex: 1, height: 36, borderRadius: 9, justifyContent: "center", alignItems: "center" },
});
