import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface TagPost {
  id: string;
  media: Array<{ mediaUrl: string }>;
}

const TILE = Dimensions.get("window").width / 3;

export default function HashtagScreen() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const router = useRouter();
  const { theme, t } = useTheme();
  const cleanTag = tag ? decodeURIComponent(tag) : "";
  const [posts, setPosts] = useState<TagPost[]>([]);

  useEffect(() => {
    if (!cleanTag) return;
    apiFetch<{ posts?: TagPost[] }>(`/api/explore/tags/${encodeURIComponent(cleanTag)}`).then(
      ({ ok, data }) => {
        if (ok && Array.isArray(data.posts)) setPosts(data.posts);
      }
    );
  }, [cleanTag]);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen options={{ title: `#${cleanTag}` }} />
      <FlatList
        data={posts}
        numColumns={3}
        keyExtractor={(p) => p.id}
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
                <View
                  style={[styles.tile, { backgroundColor: theme.secondaryBg, borderColor: theme.bg }]}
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
  tile: { width: TILE, height: TILE, borderWidth: 0.5 },
  empty: { paddingTop: 80, alignItems: "center" },
});
