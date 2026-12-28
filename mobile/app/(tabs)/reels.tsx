import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface ReelItem {
  id: string;
  caption: string | null;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  author: { id: string; username: string; avatarUrl: string };
  media: Array<{ mediaUrl: string; thumbnailUrl?: string | null }>;
}

const { width: W, height: H } = Dimensions.get("window");
const REEL_H = H;

export default function ReelsScreen() {
  const router = useRouter();
  const { t } = useTheme();
  const [reels, setReels] = useState<ReelItem[]>([]);
  const lastTapRef = useRef(0);
  const heartOpacity = useRef(new Animated.Value(0)).current;

  const loadReels = useCallback(async () => {
    const { ok, data } = await apiFetch<{ reels?: ReelItem[] }>("/api/reels");
    if (ok && Array.isArray(data.reels)) {
      setReels(data.reels);
    }
  }, []);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  const toggleLike = async (id: string, forceLike = false) => {
    setReels((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (forceLike && r.isLiked) return r;
        return {
          ...r,
          isLiked: !r.isLiked,
          likeCount: Math.max(0, r.likeCount + (r.isLiked ? -1 : 1)),
        };
      })
    );
    await apiFetch(`/api/posts/${id}/like`, { method: "POST" });
  };

  const handleTap = (id: string) => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      heartOpacity.setValue(1);
      Animated.timing(heartOpacity, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start();
      toggleLike(id, true);
    }
    lastTapRef.current = now;
  };

  if (reels.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name="film-outline" size={44} color="#8e8e8e" />
        <Text style={styles.emptyText}>{t.noPosts}</Text>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.list}
      data={reels}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      keyExtractor={(r) => r.id}
      renderItem={({ item }) => {
        const cover = resolveMediaUrl(item.media[0]?.thumbnailUrl || item.media[0]?.mediaUrl);
        return (
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => handleTap(item.id)}
            style={styles.reel}
          >
            {cover ? (
              <Image source={{ uri: cover }} style={styles.cover} resizeMode="cover" />
            ) : (
              <View style={[styles.cover, { backgroundColor: "#161b22" }]} />
            )}

            <Animated.View pointerEvents="none" style={[styles.heartBurst, { opacity: heartOpacity }]}>
              <Ionicons name="heart" size={96} color="#ffffff" />
            </Animated.View>

            <View style={styles.rightBar}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => toggleLike(item.id)}>
                <Ionicons
                  name={item.isLiked ? "heart" : "heart-outline"}
                  size={30}
                  color={item.isLiked ? "#ff3040" : "#ffffff"}
                />
                <Text style={styles.countText}>{item.likeCount}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => router.push(`/post/${item.id}`)}
              >
                <Ionicons name="chatbubble-outline" size={28} color="#ffffff" />
                <Text style={styles.countText}>{item.commentCount}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => router.push("/messages")}>
                <Ionicons name="paper-plane-outline" size={27} color="#ffffff" />
              </TouchableOpacity>
            </View>

            <View style={styles.bottomInfo}>
              <TouchableOpacity
                onPress={() => router.push(`/user/${encodeURIComponent(item.author.username)}`)}
              >
                <Text style={styles.author}>@{item.author.username}</Text>
              </TouchableOpacity>
              {item.caption ? (
                <Text style={styles.caption} numberOfLines={2}>
                  {item.caption}
                </Text>
              ) : null}
            </View>
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: "#000" },
  empty: { flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center", gap: 10 },
  emptyText: { color: "#8e8e8e", fontSize: 15 },
  reel: { width: W, height: REEL_H, backgroundColor: "#000", position: "relative" },
  cover: { width: "100%", height: "100%" },
  heartBurst: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  rightBar: { position: "absolute", right: 14, bottom: 140, alignItems: "center", gap: 20 },
  iconBtn: { alignItems: "center", gap: 4 },
  countText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  bottomInfo: { position: "absolute", left: 16, right: 80, bottom: 108, gap: 6 },
  author: { color: "#fff", fontSize: 15, fontWeight: "700" },
  caption: { color: "#f5f5f5", fontSize: 14, lineHeight: 19 },
});
