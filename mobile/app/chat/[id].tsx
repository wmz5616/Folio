import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Image,
  Modal,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

interface ChatMessage {
  id: string;
  senderId: string;
  content: string | null;
  mediaUrl?: string | null;
  messageType?: string;
  isLiked?: boolean;
  sharedPost?: {
    id: string;
    caption: string | null;
    authorUsername: string;
    authorAvatar?: string;
    thumbnailUrl?: string;
  } | null;
}

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    repliedToStory: string;
    viewPost: string;
  }
> = {
  "zh-CN": {
    repliedToStory: "回复了快拍",
    viewPost: "查看帖子",
  },
  "zh-TW": {
    repliedToStory: "回覆了限時動態",
    viewPost: "查看貼文",
  },
  en: {
    repliedToStory: "Replied to story",
    viewPost: "View post",
  },
  ja: {
    repliedToStory: "ストーリーズに返信",
    viewPost: "投稿を見る",
  },
  ko: {
    repliedToStory: "스토리에 답장함",
    viewPost: "게시물 보기",
  },
};

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const listRef = useRef<FlatList<ChatMessage>>(null);
  const mountedRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);
  const pendingScrollRef = useRef<"none" | "instant" | "smooth">("none");
  const lastTapRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    hasInitialScrolledRef.current = false;
    pendingScrollRef.current = "none";
  }, [id]);

  const scrollToBottom = useCallback((animated: boolean) => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);

  const loadMessages = useCallback(async () => {
    if (!id) return;
    const { ok, data } = await apiFetch<{ messages?: ChatMessage[] }>(
      `/api/conversations/${id}/messages`
    );
    if (!mountedRef.current) return;
    if (ok && Array.isArray(data.messages)) {
      if (!hasInitialScrolledRef.current && data.messages.length > 0) {
        hasInitialScrolledRef.current = true;
        pendingScrollRef.current = "instant";
      }
      setMessages(data.messages);
    }
  }, [id]);

  useEffect(() => {
    loadMessages();
    const timer = setInterval(loadMessages, 4000);
    return () => clearInterval(timer);
  }, [loadMessages]);

  const appendMessage = useCallback(
    (msg: ChatMessage) => {
      pendingScrollRef.current = "smooth";
      setMessages((prev) =>
        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
      );
      scrollToBottom(true);
    },
    [scrollToBottom]
  );

  const sendText = async () => {
    if (!id || !draft.trim() || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const { ok, data } = await apiFetch<{ message?: ChatMessage; error?: string }>(
        `/api/conversations/${id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ content, messageType: "TEXT" }),
        }
      );
      if (ok && data.message) {
        appendMessage(data.message);
      } else {
        setDraft(content);
        Alert.alert(t.errorTitle, data.error || t.sendFailed);
      }
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const sendHeart = async () => {
    if (!id || sending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSending(true);
    try {
      const { ok, data } = await apiFetch<{ message?: ChatMessage; error?: string }>(
        `/api/conversations/${id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ content: "❤️", messageType: "HEART" }),
        }
      );
      if (ok && data.message) {
        appendMessage(data.message);
      } else {
        Alert.alert(t.errorTitle, data.error || t.sendFailed);
      }
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const sendPhoto = async () => {
    if (!id || uploading) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.permissionTitle, t.libraryPermissionRequired);
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const a = res.assets[0];
      const uploaded = await uploadMediaNative(a.uri, a.mimeType || "image/jpeg");
      const sent = await apiFetch<{ message?: ChatMessage; error?: string }>(
        `/api/conversations/${id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ mediaUrl: uploaded.url, messageType: "IMAGE" }),
        }
      );
      if (sent.ok && sent.data.message) {
        appendMessage(sent.data.message);
      } else {
        Alert.alert(t.errorTitle, sent.data.error || t.sendFailed);
      }
    } catch {
      Alert.alert(t.errorTitle, t.uploadFailed);
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  };

  const toggleLikeMessage = useCallback(async (msg: ChatMessage) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const prevLiked = Boolean(msg.isLiked);
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, isLiked: !prevLiked } : m))
    );
    const { ok, data } = await apiFetch<{ isLiked?: boolean }>(
      `/api/messages/${msg.id}/like`,
      { method: "POST" }
    );
    if (!mountedRef.current) return;
    if (ok && typeof data.isLiked === "boolean") {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isLiked: data.isLiked } : m))
      );
    } else if (!ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isLiked: prevLiked } : m))
      );
    }
  }, []);

  const handleBubblePress = useCallback(
    (msg: ChatMessage) => {
      const now = Date.now();
      if (
        lastTapRef.current.id === msg.id &&
        now - lastTapRef.current.time < 280
      ) {
        lastTapRef.current = { id: "", time: 0 };
        toggleLikeMessage(msg);
      } else {
        lastTapRef.current = { id: msg.id, time: now };
      }
    },
    [toggleLikeMessage]
  );

  const confirmUnsend = (msg: ChatMessage) => {
    if (msg.senderId !== user?.id) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Alert.alert(t.unsendMessage, t.unsendConfirm, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const { ok, data } = await apiFetch<{ error?: string }>(`/api/messages/${msg.id}`, {
            method: "DELETE",
          });
          if (ok) {
            setMessages((prev) => prev.filter((m) => m.id !== msg.id));
          } else {
            Alert.alert(t.errorTitle, data.error || t.actionFailed);
          }
        },
      },
    ]);
  };

  const renderMessageContent = (item: ChatMessage, isMine: boolean) => {
    const type = item.messageType || "TEXT";

    // 1. HEART message
    if (type === "HEART") {
      return (
        <TouchableOpacity
          onPress={() => handleBubblePress(item)}
          onLongPress={() => confirmUnsend(item)}
          activeOpacity={0.8}
          style={styles.heartWrap}
        >
          <Ionicons name="heart" size={44} color={theme.danger} />
        </TouchableOpacity>
      );
    }

    // 2. POST_SHARE message
    if (type === "POST_SHARE" && item.sharedPost) {
      const thumbUri = resolveMediaUrl(item.sharedPost.thumbnailUrl);
      const authorAvatarUri = resolveMediaUrl(item.sharedPost.authorAvatar);
      return (
        <TouchableOpacity
          onPress={() => router.push(`/post/${item.sharedPost!.id}`)}
          onLongPress={() => confirmUnsend(item)}
          activeOpacity={0.85}
          style={[
            styles.postCard,
            {
              backgroundColor: theme.elevated,
              borderColor: theme.border,
            },
          ]}
        >
          <View style={styles.postCardHeader}>
            {authorAvatarUri ? (
              <Image source={{ uri: authorAvatarUri }} style={styles.postCardAvatar} />
            ) : (
              <View
                style={[styles.postCardAvatar, { backgroundColor: theme.secondaryBg }]}
              />
            )}
            <Text
              numberOfLines={1}
              style={[styles.postCardAuthor, { color: theme.text }]}
            >
              {item.sharedPost.authorUsername}
            </Text>
          </View>
          {thumbUri ? (
            <Image
              source={{ uri: thumbUri }}
              style={styles.postCardImage}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.postCardImage,
                {
                  backgroundColor: theme.secondaryBg,
                  justifyContent: "center",
                  alignItems: "center",
                },
              ]}
            >
              <Ionicons name="image-outline" size={28} color={theme.secondaryText} />
            </View>
          )}
          <View style={styles.postCardFooter}>
            <Text
              numberOfLines={2}
              style={{ color: theme.text, fontSize: 13 }}
            >
              {item.sharedPost.caption || t.sharedPost}
            </Text>
            <Text style={{ color: theme.secondaryText, fontSize: 11, marginTop: 3 }}>
              {l.viewPost}
            </Text>
          </View>
        </TouchableOpacity>
      );
    }

    // 3. IMAGE message (tappable lightbox)
    if (type === "IMAGE" || item.mediaUrl) {
      const resolvedUrl = resolveMediaUrl(item.mediaUrl);
      return (
        <TouchableOpacity
          onPress={() => {
            if (resolvedUrl) setLightboxUrl(resolvedUrl);
          }}
          onLongPress={() => confirmUnsend(item)}
          activeOpacity={0.9}
          style={[
            styles.imageBubble,
            { backgroundColor: theme.secondaryBg },
          ]}
        >
          {resolvedUrl ? (
            <Image
              source={{ uri: resolvedUrl }}
              style={styles.photo}
              resizeMode="cover"
            />
          ) : null}
        </TouchableOpacity>
      );
    }

    // 4. STORY_REPLY message
    if (type === "STORY_REPLY") {
      return (
        <TouchableOpacity
          onPress={() => handleBubblePress(item)}
          onLongPress={() => confirmUnsend(item)}
          activeOpacity={0.85}
          style={{ alignItems: isMine ? "flex-end" : "flex-start" }}
        >
          <View
            style={[
              styles.storyQuotePill,
              {
                borderLeftColor: theme.secondaryText,
                backgroundColor: theme.secondaryBg,
              },
            ]}
          >
            <Ionicons name="aperture-outline" size={13} color={theme.secondaryText} />
            <Text style={{ color: theme.secondaryText, fontSize: 11, fontWeight: "600" }}>
              {l.repliedToStory}
            </Text>
          </View>
          <View
            style={[
              styles.bubble,
              { backgroundColor: isMine ? "#3797f0" : theme.secondaryBg },
            ]}
          >
            <Text style={{ color: isMine ? "#fff" : theme.text, fontSize: 14 }}>
              {item.content || "..."}
            </Text>
          </View>
        </TouchableOpacity>
      );
    }

    // 5. Default TEXT / fallback
    const displayText = item.content || (type === "POST_SHARE" ? t.sharedPost : "...");
    return (
      <TouchableOpacity
        onPress={() => handleBubblePress(item)}
        onLongPress={() => confirmUnsend(item)}
        activeOpacity={0.85}
        style={[
          styles.bubble,
          {
            backgroundColor: isMine ? "#3797f0" : theme.secondaryBg,
          },
        ]}
      >
        <Text style={{ color: isMine ? "#fff" : theme.text, fontSize: 14 }}>
          {displayText}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 76}
    >
      <Stack.Screen options={{ title: t.messages }} />
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 14, gap: 8 }}
        onContentSizeChange={() => {
          if (pendingScrollRef.current !== "none") {
            const animated = pendingScrollRef.current === "smooth";
            pendingScrollRef.current = "none";
            scrollToBottom(animated);
          }
        }}
        renderItem={({ item }) => {
          const isMine = item.senderId === user?.id;
          return (
            <View
              style={[
                styles.bubbleRow,
                {
                  alignSelf: isMine ? "flex-end" : "flex-start",
                  marginBottom: item.isLiked ? 10 : 0,
                },
              ]}
            >
              {renderMessageContent(item, isMine)}
              {item.isLiked ? (
                <View
                  style={[
                    styles.likePill,
                    {
                      backgroundColor: theme.elevated,
                      borderColor: theme.bg,
                      [isMine ? "right" : "left"]: 8,
                    },
                  ]}
                >
                  <Ionicons name="heart" size={12} color={theme.danger} />
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {/* Full-Screen Image Lightbox Modal */}
      <Modal
        visible={Boolean(lightboxUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxUrl(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <TouchableOpacity
            onPress={() => setLightboxUrl(null)}
            style={[styles.lightboxClose, { top: Math.max(16, insets.top + 8) }]}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {lightboxUrl ? (
            <Image
              source={{ uri: lightboxUrl }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>

      <View
        style={[
          styles.composer,
          {
            borderTopColor: theme.border,
            backgroundColor: theme.bg,
            paddingBottom: Math.max(10, insets.bottom),
          },
        ]}
      >
        <TouchableOpacity onPress={sendPhoto} disabled={uploading} style={{ padding: 6 }}>
          {uploading ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <Ionicons name="image-outline" size={24} color={theme.text} />
          )}
        </TouchableOpacity>
        <TextInput
          style={[
            styles.input,
            {
              borderColor: theme.border,
              backgroundColor: theme.elevated,
              color: theme.text,
            },
          ]}
          placeholder={t.messagePlaceholder}
          placeholderTextColor={theme.secondaryText}
          value={draft}
          onChangeText={setDraft}
          returnKeyType="send"
          onSubmitEditing={sendText}
        />
        {draft.trim().length > 0 ? (
          <TouchableOpacity onPress={sendText} disabled={sending}>
            <Text
              style={{
                color: theme.primary,
                fontWeight: "700",
                paddingHorizontal: 8,
                opacity: sending ? 0.4 : 1,
              }}
            >
              {t.sendAction}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={sendHeart}
            disabled={sending}
            style={{ paddingHorizontal: 6, paddingVertical: 4 }}
          >
            <Ionicons name="heart" size={26} color={theme.danger} />
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bubbleRow: { maxWidth: "78%", position: "relative" },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, overflow: "hidden" },
  imageBubble: { borderRadius: 14, overflow: "hidden" },
  heartWrap: { padding: 4 },
  postCard: {
    width: 224,
    borderRadius: 16,
    borderWidth: 0.5,
    overflow: "hidden",
  },
  postCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  postCardAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  postCardAuthor: {
    fontSize: 13,
    fontWeight: "700",
    flex: 1,
  },
  postCardImage: {
    width: 224,
    height: 224,
  },
  postCardFooter: {
    padding: 10,
  },
  storyQuotePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderLeftWidth: 3,
    marginBottom: 4,
  },
  likePill: {
    position: "absolute",
    bottom: -10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  photo: { width: 210, height: 210, borderRadius: 14 },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.95)",
    justifyContent: "center",
    alignItems: "center",
  },
  lightboxClose: {
    position: "absolute",
    right: 16,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    justifyContent: "center",
    alignItems: "center",
  },
  lightboxImage: {
    width: "100%",
    height: "82%",
  },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderTopWidth: 0.5 },
  input: { flex: 1, height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
});
