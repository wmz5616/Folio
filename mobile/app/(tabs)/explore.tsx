import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  SafeAreaView,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface ExplorePost {
  id: string;
  media: Array<{ mediaUrl: string }>;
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

const TILE = Dimensions.get("window").width / 3;

export default function ExploreScreen() {
  const router = useRouter();
  const { theme, t } = useTheme();
  const [query, setQuery] = useState("");
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [users, setUsers] = useState<SearchUser[]>([]);
  const [tags, setTags] = useState<SearchTag[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadExplore = useCallback(async () => {
    setRefreshing(true);
    const { ok, data } = await apiFetch<{ posts?: ExplorePost[] }>("/api/explore");
    if (ok && Array.isArray(data.posts)) {
      setPosts(data.posts);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadExplore();
  }, [loadExplore]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers([]);
      setTags([]);
      return;
    }
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{ users?: SearchUser[]; hashtags?: SearchTag[] }>(
        `/api/search?q=${encodeURIComponent(trimmed)}`
      );
      if (ok) {
        setUsers(Array.isArray(data.users) ? data.users : []);
        setTags(Array.isArray(data.hashtags) ? data.hashtags : []);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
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
          contentContainerStyle={{ paddingBottom: 108 }}
          keyExtractor={(u) => u.id}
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
          contentContainerStyle={{ paddingBottom: 108 }}
          numColumns={3}
          keyExtractor={(p) => p.id}
          refreshing={refreshing}
          onRefresh={loadExplore}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noPosts}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const uri = resolveMediaUrl(item.media[0]?.mediaUrl);
            return (
              <TouchableOpacity onPress={() => router.push(`/post/${item.id}`)}>
                {uri ? (
                  <Image source={{ uri }} style={[styles.tile, { borderColor: theme.bg }]} />
                ) : (
                  <View style={[styles.tile, { backgroundColor: theme.secondaryBg, borderColor: theme.bg }]} />
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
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
  tile: { width: TILE, height: TILE, borderWidth: 0.5 },
  empty: { paddingTop: 100, alignItems: "center" },
});
