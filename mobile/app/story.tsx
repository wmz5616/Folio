import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Animated,
  Easing,
  PanResponder,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface StoryItem {
  id: string;
  mediaUrl: string;
  caption?: string | null;
  isLiked?: boolean;
  viewCount?: number;
}

interface StoryGroup {
  user: { id: string; username: string; avatarUrl: string };
  stories: StoryItem[];
}

const STORY_DURATION_MS = 5000;

export default function StoryViewerScreen() {
  const { groupIndex } = useLocalSearchParams<{ groupIndex?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const heightRef = useRef(H);
  heightRef.current = H;

  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [gIdx, setGIdx] = useState(Number(groupIndex) || 0);
  const [sIdx, setSIdx] = useState(0);
  const [holdPaused, setHoldPaused] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});

  const progressAnim = useRef(new Animated.Value(0)).current;
  const progressValueRef = useRef(0);
  const activeStoryIdRef = useRef<string | null>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const replySentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ groups?: StoryGroup[] }>("/api/stories")
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok && Array.isArray(data.groups)) {
          setGroups(data.groups);
          const initial = Number(groupIndex) || 0;
          setGIdx(Math.min(Math.max(0, initial), Math.max(0, data.groups.length - 1)));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (replySentTimerRef.current) clearTimeout(replySentTimerRef.current);
    };
  }, [groupIndex]);

  const currentGroup = groups[gIdx];
  const currentStory = currentGroup?.stories[sIdx];
  const isOwnStory = Boolean(user && currentGroup && user.id === currentGroup.user.id);
  const isLiked = currentStory ? likedMap[currentStory.id] ?? Boolean(currentStory.isLiked) : false;
  const isPaused = holdPaused || inputFocused || isDragging || deleting;

  const resetProgress = useCallback(() => {
    progressValueRef.current = 0;
    progressAnim.setValue(0);
  }, [progressAnim]);

  const goNext = useCallback(() => {
    resetProgress();
    if (!currentGroup) {
      router.back();
      return;
    }
    if (sIdx < currentGroup.stories.length - 1) {
      setSIdx((i) => i + 1);
    } else if (gIdx < groups.length - 1) {
      setGIdx((g) => g + 1);
      setSIdx(0);
    } else {
      router.back();
    }
  }, [currentGroup, sIdx, gIdx, groups.length, router, resetProgress]);

  const goPrev = useCallback(() => {
    resetProgress();
    if (sIdx > 0) {
      setSIdx((i) => i - 1);
    } else if (gIdx > 0) {
      const prevGroup = groups[gIdx - 1];
      setGIdx((g) => g - 1);
      setSIdx(Math.max(0, (prevGroup?.stories.length || 1) - 1));
    }
  }, [sIdx, gIdx, groups, resetProgress]);

  // Record view whenever the active story changes
  useEffect(() => {
    if (!currentStory) return;
    activeStoryIdRef.current = currentStory.id;
    resetProgress();
    apiFetch(`/api/stories/${currentStory.id}/view`, { method: "POST" }).catch(() => {});
  }, [currentStory?.id, resetProgress]);

  // Real animated progress bar for active segment with pause/resume support
  useEffect(() => {
    if (!currentStory) return;
    const storyId = currentStory.id;
    if (isPaused) {
      progressAnim.stopAnimation((val) => {
        if (activeStoryIdRef.current === storyId) {
          progressValueRef.current = val;
        }
      });
      return;
    }

    const remainingRatio = Math.max(0, 1 - progressValueRef.current);
    const remainingMs = Math.max(80, Math.round(STORY_DURATION_MS * remainingRatio));
    const anim = Animated.timing(progressAnim, {
      toValue: 1,
      duration: remainingMs,
      easing: Easing.linear,
      useNativeDriver: false,
    });

    anim.start(({ finished }) => {
      if (finished && activeStoryIdRef.current === storyId) {
        progressValueRef.current = 0;
        goNext();
      }
    });

    return () => {
      anim.stop();
      progressAnim.stopAnimation((val) => {
        if (activeStoryIdRef.current === storyId) {
          progressValueRef.current = val;
        }
      });
    };
  }, [currentStory?.id, isPaused, goNext, progressAnim]);

  // Swipe-down-to-close gesture using PanResponder
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gestureState) =>
          gestureState.dy > 12 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.2,
        onPanResponderGrant: () => {
          setIsDragging(true);
        },
        onPanResponderMove: (_evt, gestureState) => {
          if (gestureState.dy > 0) {
            dragY.setValue(gestureState.dy);
          }
        },
        onPanResponderRelease: (_evt, gestureState) => {
          if (gestureState.dy > 110 || gestureState.vy > 0.75) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            Animated.timing(dragY, {
              toValue: heightRef.current,
              duration: 180,
              useNativeDriver: true,
            }).start(() => router.back());
          } else {
            setIsDragging(false);
            Animated.spring(dragY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 6,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
          Animated.spring(dragY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [dragY, router]
  );

  const toggleStoryLike = async () => {
    if (!currentStory || !user || isOwnStory) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const next = !isLiked;
    setLikedMap((prev) => ({ ...prev, [currentStory.id]: next }));
    await apiFetch(`/api/stories/${currentStory.id}/view`, {
      method: "POST",
      body: JSON.stringify({ toggleLike: true }),
    }).catch(() => {});
  };

  const sendQuickReply = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || !currentGroup || !currentStory || !user || isOwnStory || sendingReply) return;

    setSendingReply(true);
    try {
      const convRes = await apiFetch<{
        conversationId?: string;
        conversation?: { id: string };
        error?: string;
      }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ targetUserId: currentGroup.user.id }),
      });
      const convId = convRes.data.conversationId || convRes.data.conversation?.id;
      if (!convRes.ok || !convId) {
        Alert.alert(t.errorTitle, convRes.data.error || t.sendFailed);
        return;
      }
      const msgRes = await apiFetch<{ error?: string }>(
        `/api/conversations/${convId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            content: trimmed,
            storyId: currentStory.id,
            messageType: "STORY_REPLY",
          }),
        }
      );
      if (msgRes.ok) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setReplyText("");
        Keyboard.dismiss();
        setReplySent(true);
        if (replySentTimerRef.current) clearTimeout(replySentTimerRef.current);
        replySentTimerRef.current = setTimeout(() => setReplySent(false), 2000);
      } else {
        Alert.alert(t.errorTitle, msgRes.data.error || t.sendFailed);
      }
    } finally {
      setSendingReply(false);
    }
  };

  const confirmDeleteStory = () => {
    if (!currentStory || !currentGroup || !isOwnStory || deleting) return;
    setHoldPaused(true);
    Alert.alert(t.deleteStory, t.deleteStoryConfirm, [
      {
        text: t.cancel,
        style: "cancel",
        onPress: () => setHoldPaused(false),
      },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          setDeleting(true);
          try {
            const { ok, data } = await apiFetch<{ error?: string }>(
              `/api/stories/${currentStory.id}`,
              { method: "DELETE" }
            );
            if (!ok) {
              Alert.alert(t.errorTitle, data.error || t.actionFailed);
              return;
            }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            resetProgress();
            const remainingStories = currentGroup.stories.filter(
              (st) => st.id !== currentStory.id
            );
            if (remainingStories.length > 0) {
              setGroups((prev) =>
                prev.map((g, idx) =>
                  idx === gIdx ? { ...g, stories: remainingStories } : g
                )
              );
              setSIdx((prev) => Math.min(prev, remainingStories.length - 1));
            } else {
              const remainingGroups = groups.filter((_, idx) => idx !== gIdx);
              if (remainingGroups.length === 0) {
                router.back();
                return;
              }
              setGroups(remainingGroups);
              setGIdx((prev) => Math.min(prev, remainingGroups.length - 1));
              setSIdx(0);
            }
          } finally {
            setDeleting(false);
            setHoldPaused(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View
        style={[
          styles.container,
          styles.center,
          { backgroundColor: "#000000", paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!currentGroup || !currentStory) {
    return (
      <View
        style={[
          styles.container,
          styles.center,
          { backgroundColor: "#000000", paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <TouchableOpacity
          style={[styles.fallbackCloseBtn, { backgroundColor: "rgba(255,255,255,0.16)" }]}
          onPress={() => router.back()}
        >
          <Ionicons name="close" size={24} color="#ffffff" />
        </TouchableOpacity>
      </View>
    );
  }

  const avatarUri = resolveMediaUrl(currentGroup.user.avatarUrl);
  const animatedScale = dragY.interpolate({
    inputRange: [0, Math.max(1, H)],
    outputRange: [1, 0.88],
    extrapolate: "clamp",
  });

  return (
    <View style={[styles.container, { backgroundColor: "#000000" }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.storySheet,
            {
              backgroundColor: "#000000",
              transform: [{ translateY: dragY }, { scale: animatedScale }],
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={1}
            onLongPress={() => setHoldPaused(true)}
            onPressOut={() => setHoldPaused(false)}
            onPress={(e) => {
              if (inputFocused) {
                Keyboard.dismiss();
                return;
              }
              if (e.nativeEvent.locationX < W / 3) {
                goPrev();
              } else {
                goNext();
              }
            }}
            style={styles.mediaWrap}
          >
            <Image
              source={{ uri: resolveMediaUrl(currentStory.mediaUrl) }}
              style={[styles.media, { backgroundColor: theme.secondaryBg }]}
              resizeMode="cover"
            />

            {/* Top scrim with animated progress segments + header */}
            <View style={[styles.topOverlay, { paddingTop: insets.top + 10 }]}>
              <View style={styles.progressRow}>
                {currentGroup.stories.map((st, idx) => {
                  const isCompleted = idx < sIdx;
                  const isActive = idx === sIdx;
                  return (
                    <View key={st.id} style={styles.progressTrack}>
                      {isCompleted ? (
                        <View style={[styles.progressFill, { width: "100%" }]} />
                      ) : isActive ? (
                        <Animated.View
                          style={[
                            styles.progressFill,
                            {
                              width: progressAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: ["0%", "100%"],
                              }),
                            },
                          ]}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              <View style={styles.topBar}>
                <TouchableOpacity
                  style={styles.authorRow}
                  onPress={() => {
                    router.back();
                    router.push(`/user/${encodeURIComponent(currentGroup.user.username)}`);
                  }}
                >
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                  )}
                  <Text style={styles.username} numberOfLines={1}>
                    {currentGroup.user.username}
                  </Text>
                </TouchableOpacity>

                <View style={styles.topActions}>
                  {isOwnStory && (
                    <TouchableOpacity
                      onPress={confirmDeleteStory}
                      disabled={deleting}
                      style={[
                        styles.deleteBtn,
                        { backgroundColor: theme.danger, opacity: deleting ? 0.5 : 1 },
                      ]}
                    >
                      <Ionicons name="trash-outline" size={14} color="#ffffff" />
                      <Text style={styles.deleteBtnText}>{t.deleteStory}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => router.back()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close" size={28} color="#ffffff" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Caption + reply sent feedback */}
            <View style={styles.captionOverlay} pointerEvents="none">
              {currentStory.caption ? (
                <View style={styles.captionBox}>
                  <Text style={styles.caption}>{currentStory.caption}</Text>
                </View>
              ) : null}
              {replySent ? (
                <View style={[styles.sentToast, { backgroundColor: theme.success }]}>
                  <Ionicons name="checkmark-circle" size={15} color="#ffffff" />
                  <Text style={styles.sentToastText}>{t.replySent}</Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>

          {/* Bottom quick-reply bar or author view count */}
          {user && !isOwnStory ? (
            <View
              style={[
                styles.replyBar,
                {
                  backgroundColor: theme.elevated,
                  borderTopColor: theme.border,
                  paddingBottom: Math.max(10, insets.bottom + 4),
                },
              ]}
            >
              <TextInput
                style={[
                  styles.replyInput,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.secondaryBg,
                    color: theme.text,
                  },
                ]}
                placeholder={t.replyToStory}
                placeholderTextColor={theme.secondaryText}
                value={replyText}
                onChangeText={setReplyText}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                returnKeyType="send"
                onSubmitEditing={sendQuickReply}
              />
              <TouchableOpacity
                onPress={toggleStoryLike}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name={isLiked ? "heart" : "heart-outline"}
                  size={26}
                  color={isLiked ? theme.danger : theme.text}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={sendQuickReply}
                disabled={!replyText.trim() || sendingReply}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ opacity: replyText.trim() && !sendingReply ? 1 : 0.4 }}
              >
                {sendingReply ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Ionicons name="paper-plane" size={23} color={theme.primary} />
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View
              style={[
                styles.ownerFooter,
                {
                  backgroundColor: theme.elevated,
                  borderTopColor: theme.border,
                  paddingBottom: Math.max(12, insets.bottom + 4),
                },
              ]}
            >
              <Ionicons name="eye-outline" size={18} color={theme.secondaryText} />
              <Text style={[styles.ownerFooterText, { color: theme.secondaryText }]}>
                {currentStory.viewCount ?? 0} {t.seenBy}
              </Text>
            </View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  center: { justifyContent: "center", alignItems: "center" },
  fallbackCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  storySheet: { flex: 1, overflow: "hidden" },
  mediaWrap: { flex: 1, position: "relative" },
  media: { width: "100%", height: "100%" },
  topOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 10,
    paddingHorizontal: 12,
    paddingBottom: 16,
    backgroundColor: "rgba(0,0,0,0.34)",
  },
  progressRow: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 10,
  },
  progressTrack: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.35)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#ffffff",
    borderRadius: 2,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
  },
  username: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  deleteBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  captionOverlay: {
    position: "absolute",
    bottom: 16,
    left: 16,
    right: 16,
    alignItems: "center",
    gap: 8,
  },
  captionBox: {
    width: "100%",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  caption: { color: "#ffffff", fontSize: 15, textAlign: "center", lineHeight: 21 },
  sentToast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  sentToastText: { color: "#ffffff", fontSize: 13, fontWeight: "600" },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 0.5,
  },
  replyInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  ownerFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: 0.5,
  },
  ownerFooterText: {
    fontSize: 13,
    fontWeight: "600",
  },
});
