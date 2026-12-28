import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Image,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Share,
  Alert,
  Pressable,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { API_BASE_URL, apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";

interface PeerUser {
  id: string;
  username: string;
  fullName?: string | null;
  avatarUrl: string;
  isVerified?: boolean;
}

interface ConversationRow {
  id: string;
  isGroup: boolean;
  title?: string | null;
  otherUsers: PeerUser[];
}

interface RecipientItem {
  key: string;
  conversationId?: string;
  targetUserId?: string;
  title: string;
  subtitle?: string;
  avatarUrl: string;
  isVerified?: boolean;
}

export interface SharePostSheetProps {
  visible: boolean;
  postId: string | null;
  postAuthorUsername?: string;
  onClose: () => void;
}

export function SharePostSheet({
  visible,
  postId,
  postAuthorUsername,
  onClose,
}: SharePostSheetProps) {
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [recentRecipients, setRecentRecipients] = useState<RecipientItem[]>([]);
  const [searchRecipients, setSearchRecipients] = useState<RecipientItem[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [searching, setSearching] = useState(false);
  const [sendingKeys, setSendingKeys] = useState<Record<string, boolean>>({});
  const [sentKeys, setSentKeys] = useState<Record<string, boolean>>({});
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConversations = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const { ok, data } = await apiFetch<{
        conversations?: ConversationRow[];
        requests?: ConversationRow[];
      }>("/api/conversations");
      if (ok) {
        const merged = [
          ...(Array.isArray(data.conversations) ? data.conversations : []),
          ...(Array.isArray(data.requests) ? data.requests : []),
        ];
        const mapped: RecipientItem[] = merged.map((conv) => {
          const primaryPeer = conv.otherUsers?.[0];
          const title = conv.isGroup
            ? conv.title || conv.otherUsers.map((u) => u.username).join(", ")
            : primaryPeer?.username || "User";
          const subtitle = conv.isGroup
            ? `${conv.otherUsers.length} members`
            : primaryPeer?.fullName || undefined;
          return {
            key: `conv:${conv.id}`,
            conversationId: conv.id,
            targetUserId: !conv.isGroup ? primaryPeer?.id : undefined,
            title,
            subtitle,
            avatarUrl: primaryPeer?.avatarUrl || "",
            isVerified: !conv.isGroup ? Boolean(primaryPeer?.isVerified) : false,
          };
        });
        setRecentRecipients(mapped);
      }
    } finally {
      setLoadingRecent(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setNote("");
      setSearchRecipients([]);
      setSendingKeys({});
      setSentKeys({});
      void loadConversations();
    }
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [visible, loadConversations]);

  useEffect(() => {
    if (!visible) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchRecipients([]);
      setSearching(false);
      return;
    }
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const { ok, data } = await apiFetch<{ users?: PeerUser[] }>(
          `/api/search?q=${encodeURIComponent(trimmed)}`
        );
        if (ok && Array.isArray(data.users)) {
          const convByUserId = new Map<string, string>();
          for (const rec of recentRecipients) {
            if (rec.targetUserId && rec.conversationId) {
              convByUserId.set(rec.targetUserId, rec.conversationId);
            }
          }
          setSearchRecipients(
            data.users.map((u) => {
              const existingConvId = convByUserId.get(u.id);
              return {
                key: existingConvId ? `conv:${existingConvId}` : `user:${u.id}`,
                conversationId: existingConvId,
                targetUserId: u.id,
                title: u.username,
                subtitle: u.fullName || undefined,
                avatarUrl: u.avatarUrl || "",
                isVerified: Boolean(u.isVerified),
              };
            })
          );
        }
      } finally {
        setSearching(false);
      }
    }, 240);
  }, [query, visible, recentRecipients]);

  const handleSendToRecipient = async (item: RecipientItem) => {
    if (!postId || sendingKeys[item.key] || sentKeys[item.key]) return;
    setSendingKeys((prev) => ({ ...prev, [item.key]: true }));
    try {
      let convId = item.conversationId;
      if (!convId && item.targetUserId) {
        const convRes = await apiFetch<{ conversationId?: string; error?: string }>(
          "/api/conversations",
          {
            method: "POST",
            body: JSON.stringify({ targetUserId: item.targetUserId }),
          }
        );
        if (!convRes.ok || !convRes.data.conversationId) {
          Alert.alert(t.errorTitle, convRes.data.error || t.sendFailed);
          return;
        }
        convId = convRes.data.conversationId;
      }

      if (!convId) {
        Alert.alert(t.errorTitle, t.sendFailed);
        return;
      }

      const trimmedNote = note.trim();
      const msgRes = await apiFetch<{ error?: string }>(
        `/api/conversations/${convId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            messageType: "POST_SHARE",
            sharedPostId: postId,
            ...(trimmedNote ? { content: trimmedNote } : {}),
          }),
        }
      );

      if (msgRes.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSentKeys((prev) => ({ ...prev, [item.key]: true }));
      } else {
        Alert.alert(t.errorTitle, msgRes.data.error || t.sendFailed);
      }
    } finally {
      setSendingKeys((prev) => ({ ...prev, [item.key]: false }));
    }
  };

  const handleCopyOrShareLink = async () => {
    if (!postId) return;
    const url = `${API_BASE_URL}/post/${postId}`;
    const message = postAuthorUsername ? `@${postAuthorUsername}: ${url}` : url;
    try {
      await Share.share({ message, url });
    } catch {
      // User dismissed native share sheet
    }
  };

  const activeList = query.trim().length > 0 ? searchRecipients : recentRecipients;
  const isLoading = query.trim().length > 0 ? searching : loadingRecent;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.elevated,
              paddingBottom: Math.max(18, insets.bottom + 10),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
          </View>

          <View style={[styles.headerRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>{t.shareTo}</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={22} color={theme.secondaryText} />
            </TouchableOpacity>
          </View>

          <View style={styles.searchWrap}>
            <View
              style={[
                styles.searchBar,
                { backgroundColor: theme.secondaryBg, borderColor: theme.border },
              ]}
            >
              <Ionicons name="search" size={17} color={theme.secondaryText} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder={t.searchUsersPlaceholder}
                placeholderTextColor={theme.secondaryText}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {query.length > 0 ? (
                <TouchableOpacity onPress={() => setQuery("")}>
                  <Ionicons name="close-circle" size={17} color={theme.secondaryText} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <View style={styles.noteWrap}>
            <TextInput
              style={[
                styles.noteInput,
                {
                  color: theme.text,
                  backgroundColor: theme.bg,
                  borderColor: theme.border,
                },
              ]}
              placeholder={t.addNotePlaceholder}
              placeholderTextColor={theme.secondaryText}
              value={note}
              onChangeText={setNote}
              maxLength={300}
            />
          </View>

          {query.trim().length === 0 && recentRecipients.length > 0 ? (
            <Text style={[styles.sectionLabel, { color: theme.secondaryText }]}>
              {t.recentChats}
            </Text>
          ) : null}

          <View style={styles.listContainer}>
            {isLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="small" color={theme.secondaryText} />
              </View>
            ) : (
              <FlatList
                data={activeList}
                keyExtractor={(item) => item.key}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <View style={styles.centerBox}>
                    <Text style={{ color: theme.secondaryText, fontSize: 13 }}>
                      {query.trim().length > 0 ? t.noResults : t.noMessages}
                    </Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const avatarUri = resolveMediaUrl(item.avatarUrl);
                  const isSending = Boolean(sendingKeys[item.key]);
                  const isSent = Boolean(sentKeys[item.key]);
                  return (
                    <View style={styles.row}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={styles.avatar} />
                      ) : (
                        <View
                          style={[
                            styles.avatar,
                            styles.avatarFallback,
                            { backgroundColor: theme.secondaryBg },
                          ]}
                        >
                          <Ionicons name="person" size={18} color={theme.secondaryText} />
                        </View>
                      )}
                      <View style={styles.rowMeta}>
                        <View style={styles.nameRow}>
                          <Text
                            style={[styles.rowTitle, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          {item.isVerified ? (
                            <Ionicons name="checkmark-circle" size={14} color="#0095F6" />
                          ) : null}
                        </View>
                        {item.subtitle ? (
                          <Text
                            style={[styles.rowSubtitle, { color: theme.secondaryText }]}
                            numberOfLines={1}
                          >
                            {item.subtitle}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        style={[
                          styles.sendBtn,
                          {
                            backgroundColor: isSent
                              ? theme.secondaryBg
                              : theme.primaryButton,
                          },
                        ]}
                        disabled={isSending || isSent}
                        onPress={() => handleSendToRecipient(item)}
                      >
                        {isSending ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <Text
                            style={[
                              styles.sendBtnText,
                              { color: isSent ? theme.secondaryText : "#ffffff" },
                            ]}
                          >
                            {isSent ? t.sent : t.sendAction}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                }}
              />
            )}
          </View>

          <View style={[styles.footerActions, { borderTopColor: theme.border }]}>
            <TouchableOpacity
              style={[styles.footerActionBtn, { backgroundColor: theme.secondaryBg }]}
              onPress={handleCopyOrShareLink}
            >
              <Ionicons name="link-outline" size={19} color={theme.text} />
              <Text style={[styles.footerActionText, { color: theme.text }]}>
                {t.copyLink}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "80%",
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 0.5,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 0.5,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  noteWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  noteInput: {
    height: 38,
    borderRadius: 10,
    borderWidth: 0.5,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  listContainer: {
    minHeight: 180,
    maxHeight: 300,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarFallback: {
    justifyContent: "center",
    alignItems: "center",
  },
  rowMeta: {
    flex: 1,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: "600",
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  sendBtn: {
    minWidth: 68,
    height: 32,
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  sendBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  footerActions: {
    borderTopWidth: 0.5,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  footerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 42,
    borderRadius: 12,
  },
  footerActionText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
