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
  reactions?: Record<string, string>;
  replyTo?: {
    id: string;
    senderUsername: string;
    content: string | null;
    messageType: string;
  } | null;
  createdAt?: string;
  sender?: { username?: string };
  sharedPost?: {
    id: string;
    caption: string | null;
    authorUsername: string;
    authorAvatar?: string;
    thumbnailUrl?: string;
  } | null;
}

const REACTION_EMOJIS = ["❤️", "😂", "😮", "😢", "😡", "👍"];
const MOBILE_GIFS = [
  { id: "party", label: "Party", url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif" },
  { id: "heart", label: "Love", url: "https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif" },
  { id: "laugh", label: "LOL", url: "https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif" },
  { id: "clap", label: "Clap", url: "https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif" },
  { id: "wow", label: "Wow", url: "https://media.giphy.com/media/5VKbvrjxpVJCM/giphy.gif" },
  { id: "fire", label: "Fire", url: "https://media.giphy.com/media/3o72FfM5HJydzafgUE/giphy.gif" },
];

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    repliedToStory: string;
    viewPost: string;
    seen: string;
    replyAction: string;
    replyingTo: string;
    voiceMessage: string;
    audioCall: string;
    videoCall: string;
    callStarted: string;
  }
> = {
  "zh-CN": {
    repliedToStory: "回复了快拍",
    viewPost: "查看帖子",
    seen: "已读",
    replyAction: "回复",
    replyingTo: "回复消息",
    voiceMessage: "语音消息",
    audioCall: "语音通话",
    videoCall: "视频通话",
    callStarted: "已发起通话",
  },
  "zh-TW": {
    repliedToStory: "回覆了限時動態",
    viewPost: "查看貼文",
    seen: "已讀",
    replyAction: "回覆",
    replyingTo: "回覆訊息",
    voiceMessage: "語音訊息",
    audioCall: "語音通話",
    videoCall: "視訊通話",
    callStarted: "已發起通話",
  },
  en: {
    repliedToStory: "Replied to story",
    viewPost: "View post",
    seen: "Seen",
    replyAction: "Reply",
    replyingTo: "Replying",
    voiceMessage: "Voice message",
    audioCall: "Audio call",
    videoCall: "Video call",
    callStarted: "Call started",
  },
  ja: {
    repliedToStory: "ストーリーズに返信",
    viewPost: "投稿を見る",
    seen: "既読",
    replyAction: "返信",
    replyingTo: "返信中",
    voiceMessage: "ボイスメッセージ",
    audioCall: "音声通話",
    videoCall: "ビデオ通話",
    callStarted: "通話を開始しました",
  },
  ko: {
    repliedToStory: "스토리에 답장함",
    viewPost: "게시물 보기",
    seen: "읽음",
    replyAction: "답장",
    replyingTo: "답장 중",
    voiceMessage: "음성 메시지",
    audioCall: "음성 통화",
    videoCall: "영상 통화",
    callStarted: "통화를 시작했습니다",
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
  const [peerLastReadAt, setPeerLastReadAt] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [actionMsg, setActionMsg] = useState<ChatMessage | null>(null);
  const [gifModalOpen, setGifModalOpen] = useState(false);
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
    const { ok, data } = await apiFetch<{
      messages?: ChatMessage[];
      peerLastReadAt?: string | null;
    }>(`/api/conversations/${id}/messages`);
    if (!mountedRef.current) return;
    if (ok && Array.isArray(data.messages)) {
      if (!hasInitialScrolledRef.current && data.messages.length > 0) {
        hasInitialScrolledRef.current = true;
        pendingScrollRef.current = "instant";
      }
      setMessages(data.messages);
      if (data.peerLastReadAt) setPeerLastReadAt(data.peerLastReadAt);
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
          body: JSON.stringify({
            content,
            messageType: "TEXT",
            ...(replyTarget ? { replyToId: replyTarget.id } : {}),
          }),
        }
      );
      if (ok && data.message) {
        setReplyTarget(null);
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

  const reactToMessage = useCallback(
    async (msg: ChatMessage, emoji: string) => {
      if (!user) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setActionMsg(null);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msg.id) return m;
          const next = { ...(m.reactions || {}) };
          if (next[user.id] === emoji) delete next[user.id];
          else next[user.id] = emoji;
          return {
            ...m,
            reactions: next,
            isLiked: Object.values(next).includes("❤️"),
          };
        })
      );
      const { ok, data } = await apiFetch<{
        reactions?: Record<string, string>;
        isLiked?: boolean;
      }>(`/api/messages/${msg.id}/react`, {
        method: "POST",
        body: JSON.stringify({ emoji }),
      });
      if (mountedRef.current && ok && data.reactions) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? { ...m, reactions: data.reactions, isLiked: Boolean(data.isLiked) }
              : m
          )
        );
      }
    },
    [user]
  );

  const sendGif = async (gifUrl: string) => {
    if (!id || sending) return;
    setGifModalOpen(false);
    setSending(true);
    try {
      const { ok, data } = await apiFetch<{ message?: ChatMessage }>(
        `/api/conversations/${id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ mediaUrl: gifUrl, messageType: "IMAGE" }),
        }
      );
      if (ok && data.message) appendMessage(data.message);
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const openMessageActions = (msg: ChatMessage) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setActionMsg(msg);
  };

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

    // 5. Default TEXT / VOICE / fallback
    const isVoice =
      Boolean(item.mediaUrl) &&
      typeof item.content === "string" &&
      item.content.startsWith("__VOICE__:");
    const displayText = isVoice
      ? `🎤 ${l.voiceMessage} (${item.content!.slice("__VOICE__:".length)}s)`
      : item.content || (type === "POST_SHARE" ? t.sharedPost : "...");
    return (
      <TouchableOpacity
        onPress={() => handleBubblePress(item)}
        onLongPress={() => openMessageActions(item)}
        activeOpacity={0.85}
        style={[
          styles.bubble,
          {
            backgroundColor: isMine ? "#3797f0" : theme.secondaryBg,
          },
        ]}
      >
        {item.replyTo ? (
          <View
            style={{
              marginBottom: 6,
              paddingLeft: 8,
              borderLeftWidth: 2,
              borderLeftColor: isMine ? "rgba(255,255,255,0.7)" : theme.primary,
            }}
          >
            <Text
              style={{
                color: isMine ? "rgba(255,255,255,0.85)" : theme.secondaryText,
                fontSize: 11,
                fontWeight: "600",
              }}
              numberOfLines={1}
            >
              @{item.replyTo.senderUsername}
            </Text>
            <Text
              style={{
                color: isMine ? "rgba(255,255,255,0.75)" : theme.secondaryText,
                fontSize: 12,
              }}
              numberOfLines={1}
            >
              {item.replyTo.content?.startsWith("__VOICE__:")
                ? l.voiceMessage
                : item.replyTo.content || item.replyTo.messageType}
            </Text>
          </View>
        ) : null}
        <Text style={{ color: isMine ? "#fff" : theme.text, fontSize: 14 }}>
          {displayText}
        </Text>
      </TouchableOpacity>
    );
  };

  const peerReadMs = peerLastReadAt ? new Date(peerLastReadAt).getTime() : 0;
  let lastSeenMineId: string | null = null;
  if (peerReadMs > 0 && user) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (
        m.senderId === user.id &&
        m.createdAt &&
        new Date(m.createdAt).getTime() <= peerReadMs
      ) {
        lastSeenMineId = m.id;
        break;
      }
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 76}
    >
      <Stack.Screen
        options={{
          title: t.messages,
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginRight: 6 }}>
              <TouchableOpacity
                onPress={() => Alert.alert(l.audioCall, l.callStarted)}
              >
                <Ionicons name="call-outline" size={22} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Alert.alert(l.videoCall, l.callStarted)}
              >
                <Ionicons name="videocam-outline" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />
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
          const reactionVals = Object.values(item.reactions || {});
          const uniqueReactions =
            reactionVals.length > 0
              ? Array.from(new Set(reactionVals))
              : item.isLiked
              ? ["❤️"]
              : [];
          return (
            <View>
              <View
                style={[
                  styles.bubbleRow,
                  {
                    alignSelf: isMine ? "flex-end" : "flex-start",
                    marginBottom: uniqueReactions.length > 0 ? 12 : 0,
                  },
                ]}
              >
                {renderMessageContent(item, isMine)}
                {uniqueReactions.length > 0 ? (
                  <View
                    style={[
                      styles.likePill,
                      {
                        backgroundColor: theme.elevated,
                        borderColor: theme.bg,
                        [isMine ? "right" : "left"]: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 2,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12 }}>
                      {uniqueReactions.slice(0, 3).join("")}
                    </Text>
                  </View>
                ) : null}
              </View>
              {item.id === lastSeenMineId ? (
                <Text
                  style={{
                    alignSelf: "flex-end",
                    fontSize: 11,
                    color: theme.secondaryText,
                    marginTop: 2,
                    marginRight: 4,
                  }}
                >
                  {l.seen}
                </Text>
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

      {/* Long-Press Reaction & Reply Modal */}
      <Modal
        visible={Boolean(actionMsg)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionMsg(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setActionMsg(null)}
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            justifyContent: "flex-end",
            padding: 16,
            paddingBottom: Math.max(24, insets.bottom + 12),
          }}
        >
          {actionMsg ? (
            <View
              style={{
                backgroundColor: theme.elevated,
                borderRadius: 18,
                padding: 14,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
                {REACTION_EMOJIS.map((em) => (
                  <TouchableOpacity
                    key={em}
                    onPress={() => reactToMessage(actionMsg, em)}
                    style={{ padding: 6 }}
                  >
                    <Text style={{ fontSize: 26 }}>{em}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                onPress={() => {
                  setReplyTarget(actionMsg);
                  setActionMsg(null);
                }}
                style={{
                  paddingVertical: 12,
                  alignItems: "center",
                  borderTopWidth: 0.5,
                  borderTopColor: theme.border,
                }}
              >
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
                  {l.replyAction}
                </Text>
              </TouchableOpacity>
              {actionMsg.senderId === user?.id ? (
                <TouchableOpacity
                  onPress={() => {
                    const target = actionMsg;
                    setActionMsg(null);
                    confirmUnsend(target);
                  }}
                  style={{
                    paddingVertical: 12,
                    alignItems: "center",
                    borderTopWidth: 0.5,
                    borderTopColor: theme.border,
                  }}
                >
                  <Text style={{ color: theme.danger, fontSize: 15, fontWeight: "600" }}>
                    {t.unsendMessage}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </TouchableOpacity>
      </Modal>

      {/* Quick GIF Picker Modal */}
      <Modal
        visible={gifModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setGifModalOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setGifModalOpen(false)}
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              backgroundColor: theme.elevated,
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
              padding: 14,
              paddingBottom: Math.max(24, insets.bottom + 12),
            }}
          >
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700", marginBottom: 10 }}>
              GIF
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {MOBILE_GIFS.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  onPress={() => sendGif(g.url)}
                  style={{ width: "31%", aspectRatio: 1.2, borderRadius: 10, overflow: "hidden" }}
                >
                  <Image source={{ uri: g.url }} style={{ width: "100%", height: "100%" }} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {replyTarget ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: theme.secondaryBg,
            borderTopWidth: 0.5,
            borderTopColor: theme.border,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>
              {l.replyingTo}
            </Text>
            <Text style={{ color: theme.secondaryText, fontSize: 12 }} numberOfLines={1}>
              {replyTarget.content?.startsWith("__VOICE__:")
                ? l.voiceMessage
                : replyTarget.content || replyTarget.messageType}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setReplyTarget(null)} style={{ padding: 4 }}>
            <Ionicons name="close" size={18} color={theme.secondaryText} />
          </TouchableOpacity>
        </View>
      ) : null}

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
        <TouchableOpacity onPress={() => setGifModalOpen(true)} style={{ padding: 4 }}>
          <View
            style={{
              borderWidth: 1.4,
              borderColor: theme.text,
              borderRadius: 5,
              paddingHorizontal: 4,
              paddingVertical: 1,
            }}
          >
            <Text style={{ color: theme.text, fontSize: 10, fontWeight: "800" }}>GIF</Text>
          </View>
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
