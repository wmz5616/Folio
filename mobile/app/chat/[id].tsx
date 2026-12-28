import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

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
  } | null;
}

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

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
          const displayText =
            item.content ||
            (item.messageType === "POST_SHARE"
              ? item.sharedPost?.caption || t.sharedPost
              : "...");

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
                {item.mediaUrl ? (
                  <Image
                    source={{ uri: resolveMediaUrl(item.mediaUrl) }}
                    style={styles.photo}
                    resizeMode="cover"
                  />
                ) : (
                  <Text style={{ color: isMine ? "#fff" : theme.text, fontSize: 14 }}>
                    {displayText}
                  </Text>
                )}
              </TouchableOpacity>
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
        <TouchableOpacity onPress={sendText} disabled={!draft.trim() || sending}>
          <Text
            style={{
              color: theme.primary,
              fontWeight: "700",
              paddingHorizontal: 8,
              opacity: draft.trim() && !sending ? 1 : 0.4,
            }}
          >
            {t.sendAction}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bubbleRow: { maxWidth: "78%", position: "relative" },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, overflow: "hidden" },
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
  photo: { width: 200, height: 200, borderRadius: 12 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderTopWidth: 0.5 },
  input: { flex: 1, height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
});
