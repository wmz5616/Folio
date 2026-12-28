import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  SafeAreaView,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";

interface StoryGroup {
  user: { id: string; username: string; avatarUrl: string };
  stories: Array<{ id: string; mediaUrl: string; caption?: string | null }>;
}

const { width: W } = Dimensions.get("window");

export default function StoryViewerScreen() {
  const { groupIndex } = useLocalSearchParams<{ groupIndex?: string }>();
  const router = useRouter();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [gIdx, setGIdx] = useState(Number(groupIndex) || 0);
  const [sIdx, setSIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    apiFetch<{ groups?: StoryGroup[] }>("/api/stories").then(({ ok, data }) => {
      if (ok && Array.isArray(data.groups)) setGroups(data.groups);
    });
  }, []);

  const currentGroup = groups[gIdx];
  const currentStory = currentGroup?.stories[sIdx];

  useEffect(() => {
    if (!currentStory || paused) return;
    apiFetch(`/api/stories/${currentStory.id}/view`, { method: "POST" }).catch(() => {});
    const timer = setTimeout(() => {
      if (sIdx < currentGroup.stories.length - 1) {
        setSIdx((i) => i + 1);
      } else if (gIdx < groups.length - 1) {
        setGIdx((g) => g + 1);
        setSIdx(0);
      } else {
        router.back();
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [currentStory, paused, sIdx, gIdx, currentGroup, groups.length, router]);

  if (!currentGroup || !currentStory) {
    return <View style={styles.container} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <TouchableOpacity
        activeOpacity={1}
        onLongPress={() => setPaused(true)}
        onPressOut={() => setPaused(false)}
        onPress={(e) => {
          if (e.nativeEvent.locationX < W / 3) {
            if (sIdx > 0) setSIdx((i) => i - 1);
            else if (gIdx > 0) {
              setGIdx((g) => g - 1);
              setSIdx(0);
            }
          } else {
            if (sIdx < currentGroup.stories.length - 1) setSIdx((i) => i + 1);
            else if (gIdx < groups.length - 1) {
              setGIdx((g) => g + 1);
              setSIdx(0);
            } else {
              router.back();
            }
          }
        }}
        style={styles.mediaWrap}
      >
        <Image
          source={{ uri: resolveMediaUrl(currentStory.mediaUrl) }}
          style={styles.media}
          resizeMode="cover"
        />

        <View style={styles.topBar}>
          <Text style={styles.username}>{currentGroup.user.username}</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
        </View>

        {currentStory.caption ? (
          <View style={styles.captionBox}>
            <Text style={styles.caption}>{currentStory.caption}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  mediaWrap: { flex: 1, position: "relative" },
  media: { width: "100%", height: "100%" },
  topBar: {
    position: "absolute",
    top: 14,
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  username: { color: "#fff", fontSize: 15, fontWeight: "700" },
  captionBox: {
    position: "absolute",
    bottom: 40,
    left: 20,
    right: 20,
    backgroundColor: "rgba(0,0,0,0.55)",
    padding: 12,
    borderRadius: 12,
  },
  caption: { color: "#fff", fontSize: 15, textAlign: "center" },
});
