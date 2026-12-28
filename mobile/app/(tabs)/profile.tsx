import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Animated,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { apiFetch, resolveMediaUrl } from "@/lib/api";

interface ProfileData {
  username: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string;
  postCount: number;
  followerCount: number;
  followingCount: number;
}

interface GridPost {
  id: string;
  media?: Array<{ mediaUrl: string; thumbnailUrl?: string | null }>;
}

const SKELETON_ROWS = [0, 1, 2, 3];

function ProfileGridSkeleton() {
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

export default function ProfileScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [posts, setPosts] = useState<GridPost[]>([]);
  const [saved, setSaved] = useState<GridPost[]>([]);
  const [activeTab, setActiveTab] = useState<"posts" | "saved">("posts");
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (!user?.username) return;
    if (isRefresh) {
      setRefreshing(true);
    }
    try {
      const { ok, data } = await apiFetch<{
        profile?: ProfileData;
        posts?: GridPost[];
        saved?: GridPost[];
      }>(`/api/users/${encodeURIComponent(user.username)}`);
      if (ok) {
        if (data.profile) setProfile(data.profile);
        if (Array.isArray(data.posts)) setPosts(data.posts);
        if (Array.isArray(data.saved)) setSaved(data.saved);
      }
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [user?.username]);

  useEffect(() => {
    loadProfile(false);
  }, [loadProfile]);

  const avatarUri = resolveMediaUrl(profile?.avatarUrl || user?.avatarUrl);
  const activeList = activeTab === "posts" ? posts : saved;

  return (
    <FlatList
      style={[styles.container, { backgroundColor: theme.bg }]}
      contentContainerStyle={{ paddingBottom: Math.max(108, insets.bottom + 92) }}
      data={activeList}
      numColumns={3}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadProfile(true)}
          tintColor={theme.text}
          colors={[theme.text]}
          progressBackgroundColor={theme.elevated}
        />
      }
      keyExtractor={(p) => p.id}
      ListHeaderComponent={
        <View>
          <View style={styles.header}>
            <View style={styles.topRow}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
              )}
              <View style={styles.stats}>
                <View style={styles.statItem}>
                  <Text style={[styles.statNum, { color: theme.text }]}>
                    {profile?.postCount ?? 0}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.secondaryText }]}>{t.posts}</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statNum, { color: theme.text }]}>
                    {profile?.followerCount ?? 0}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                    {t.followers}
                  </Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statNum, { color: theme.text }]}>
                    {profile?.followingCount ?? 0}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                    {t.followingCount}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={[styles.fullName, { color: theme.text }]}>
              {profile?.fullName || user?.fullName}
            </Text>
            {profile?.bio ? (
              <Text style={[styles.bio, { color: theme.text }]}>{profile.bio}</Text>
            ) : null}

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.secondaryBg }]}
                onPress={() => router.push("/settings")}
              >
                <Text style={[styles.actionBtnText, { color: theme.text }]}>{t.editProfile}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.secondaryBg }]}
                onPress={() => router.push("/settings")}
              >
                <Text style={[styles.actionBtnText, { color: theme.text }]}>{t.settings}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.tabRow, { borderColor: theme.border }]}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "posts" && { borderBottomWidth: 2, borderBottomColor: theme.text },
              ]}
              onPress={() => setActiveTab("posts")}
            >
              <Ionicons
                name="grid-outline"
                size={22}
                color={activeTab === "posts" ? theme.text : theme.secondaryText}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "saved" && { borderBottomWidth: 2, borderBottomColor: theme.text },
              ]}
              onPress={() => setActiveTab("saved")}
            >
              <Ionicons
                name="bookmark-outline"
                size={22}
                color={activeTab === "saved" ? theme.text : theme.secondaryText}
              />
            </TouchableOpacity>
          </View>
        </View>
      }
      ListEmptyComponent={
        initialLoading ? (
          <ProfileGridSkeleton />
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
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 16 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatar: { width: 82, height: 82, borderRadius: 41 },
  stats: { flexDirection: "row", gap: 24, marginRight: 10 },
  statItem: { alignItems: "center" },
  statNum: { fontSize: 17, fontWeight: "700" },
  statLabel: { fontSize: 13, marginTop: 2 },
  fullName: { fontSize: 15, fontWeight: "600", marginTop: 12 },
  bio: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  actionBtn: { flex: 1, height: 34, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  actionBtnText: { fontSize: 13, fontWeight: "600" },
  tabRow: { flexDirection: "row", borderTopWidth: 0.5, borderBottomWidth: 0.5 },
  tabBtn: { flex: 1, height: 44, justifyContent: "center", alignItems: "center" },
  skeletonRow: { flexDirection: "row" },
  skeletonTile: { flex: 1, aspectRatio: 1, borderWidth: 0.5 },
  empty: { paddingTop: 60, alignItems: "center" },
});
