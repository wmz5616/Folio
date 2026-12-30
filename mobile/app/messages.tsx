import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  Modal,
  StyleSheet,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

interface PeerUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isOnline?: boolean;
  lastActiveAt?: string | null;
}

interface ConversationItem {
  id: string;
  title?: string | null;
  otherUsers?: PeerUser[];
  participants?: PeerUser[];
  unreadCount?: number;
  lastMessage?: { content: string | null; messageType?: string | null } | null;
}

interface SearchUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
}

interface NoteItem {
  user: PeerUser;
  text: string;
  audience: "mutual_followers" | "close_friends";
  createdAt: string;
  expiresAt: string;
}

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    notePlaceholder: string;
    yourNote: string;
    newNote: string;
    editNote: string;
    noteInputPlaceholder: string;
    shareNote: string;
    deleteNote: string;
    mutualFollowers: string;
    closeFriends: string;
    primary: string;
    requests: string;
    accept: string;
    decline: string;
    noRequests: string;
    sentPhoto: string;
    sentHeart: string;
  }
> = {
  "zh-CN": {
    notePlaceholder: "分享想法...",
    yourNote: "你的便签",
    newNote: "新建便签",
    editNote: "编辑便签",
    noteInputPlaceholder: "分享 24 小时想法（最多 60 字）...",
    shareNote: "发布",
    deleteNote: "删除便签",
    mutualFollowers: "互相关注",
    closeFriends: "挚友",
    primary: "主要",
    requests: "请求",
    accept: "接受",
    decline: "拒绝",
    noRequests: "暂无消息请求",
    sentPhoto: "发送了一张照片",
    sentHeart: "发送了一个爱心",
  },
  "zh-TW": {
    notePlaceholder: "分享想法...",
    yourNote: "你的便利貼",
    newNote: "新增便利貼",
    editNote: "編輯便利貼",
    noteInputPlaceholder: "分享 24 小時想法（最多 60 字）...",
    shareNote: "發佈",
    deleteNote: "刪除便利貼",
    mutualFollowers: "互相關注",
    closeFriends: "摯友",
    primary: "主要",
    requests: "陌生訊息",
    accept: "接受",
    decline: "拒絕",
    noRequests: "尚無訊息請求",
    sentPhoto: "傳送了一張相片",
    sentHeart: "傳送了一顆愛心",
  },
  en: {
    notePlaceholder: "Note...",
    yourNote: "Your note",
    newNote: "New note",
    editNote: "Edit note",
    noteInputPlaceholder: "Share a 24h thought (max 60 chars)...",
    shareNote: "Share",
    deleteNote: "Delete note",
    mutualFollowers: "Followers you follow back",
    closeFriends: "Close Friends",
    primary: "Primary",
    requests: "Requests",
    accept: "Accept",
    decline: "Decline",
    noRequests: "No message requests",
    sentPhoto: "Sent a photo",
    sentHeart: "Sent a heart",
  },
  ja: {
    notePlaceholder: "ノート...",
    yourNote: "あなたのノート",
    newNote: "新規ノート",
    editNote: "ノートを編集",
    noteInputPlaceholder: "24時間のひとことをシェア（最大60文字）...",
    shareNote: "シェア",
    deleteNote: "ノートを削除",
    mutualFollowers: "相互フォロー",
    closeFriends: "親しい友達",
    primary: "メイン",
    requests: "リクエスト",
    accept: "承認",
    decline: "削除",
    noRequests: "メッセージリクエストはありません",
    sentPhoto: "写真を送信しました",
    sentHeart: "ハートを送信しました",
  },
  ko: {
    notePlaceholder: "메모...",
    yourNote: "내 메모",
    newNote: "새 메모",
    editNote: "메모 편집",
    noteInputPlaceholder: "24시간 생각을 공유하세요 (최대 60자)...",
    shareNote: "공유",
    deleteNote: "메모 삭제",
    mutualFollowers: "맞팔로우",
    closeFriends: "친한 친구",
    primary: "기본",
    requests: "요청",
    accept: "수락",
    decline: "거절",
    noRequests: "메시지 요청이 없습니다",
    sentPhoto: "사진을 보냈습니다",
    sentHeart: "하트를 보냈습니다",
  },
};

export default function MessagesInboxScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<"primary" | "requests">("primary");
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [requests, setRequests] = useState<ConversationItem[]>([]);
  const [myNote, setMyNote] = useState<NoteItem | null>(null);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // New chat modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchUser[]>([]);

  // Note composer modal
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteAudience, setNoteAudience] = useState<"mutual_followers" | "close_friends">(
    "mutual_followers"
  );
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [convRes, notesRes] = await Promise.all([
        apiFetch<{
          conversations?: ConversationItem[];
          requests?: ConversationItem[];
        }>("/api/conversations"),
        apiFetch<{ myNote?: NoteItem | null; notes?: NoteItem[] }>("/api/notes"),
      ]);
      if (convRes.ok) {
        if (Array.isArray(convRes.data.conversations)) {
          setConversations(convRes.data.conversations);
        }
        if (Array.isArray(convRes.data.requests)) {
          setRequests(convRes.data.requests);
        }
      }
      if (notesRes.ok) {
        setMyNote(notesRes.data.myNote ?? null);
        setNotes(Array.isArray(notesRes.data.notes) ? notesRes.data.notes : []);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!composeOpen) return;
    let active = true;
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{ users?: SearchUser[] }>(
        `/api/search?q=${encodeURIComponent(q)}`
      );
      if (!active) return;
      if (ok && Array.isArray(data.users)) {
        setResults(data.users.filter((u) => u.id !== user?.id));
      }
      setSearching(false);
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, composeOpen, user?.id]);

  const startChatWith = async (targetUserId: string) => {
    setComposeOpen(false);
    setQuery("");
    const { ok, data } = await apiFetch<{
      conversationId?: string;
      conversation?: { id: string };
      error?: string;
    }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ targetUserId }),
    });
    const convId = data.conversationId || data.conversation?.id;
    if (ok && convId) {
      router.push(`/chat/${convId}`);
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const openNoteModal = () => {
    setNoteDraft(myNote?.text || "");
    setNoteAudience(myNote?.audience || "mutual_followers");
    setNoteModalOpen(true);
  };

  const handleSaveNote = async () => {
    const text = noteDraft.trim();
    if (!text || savingNote) return;
    setSavingNote(true);
    try {
      const { ok, data } = await apiFetch<{ note?: NoteItem; error?: string }>("/api/notes", {
        method: "POST",
        body: JSON.stringify({ text, audience: noteAudience }),
      });
      if (ok && data.note) {
        setMyNote(data.note);
        setNoteModalOpen(false);
      } else {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async () => {
    if (savingNote) return;
    setSavingNote(true);
    try {
      const { ok, data } = await apiFetch<{ error?: string }>("/api/notes", {
        method: "DELETE",
      });
      if (ok) {
        setMyNote(null);
        setNoteDraft("");
        setNoteModalOpen(false);
      } else {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleRequestAction = async (item: ConversationItem, action: "accept" | "delete") => {
    setRequests((prev) => prev.filter((r) => r.id !== item.id));
    if (action === "accept") {
      setConversations((prev) =>
        prev.some((c) => c.id === item.id) ? prev : [item, ...prev]
      );
    }
    const { ok, data } = await apiFetch<{ error?: string }>(
      `/api/conversations/${item.id}/request`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      }
    );
    if (!ok) {
      setRequests((prev) => [item, ...prev]);
      if (action === "accept") {
        setConversations((prev) => prev.filter((c) => c.id !== item.id));
      }
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const formatPreview = (item: ConversationItem) => {
    if (item.lastMessage?.content) return item.lastMessage.content;
    if (item.lastMessage?.messageType === "POST_SHARE") return t.sharedPost;
    if (item.lastMessage?.messageType === "IMAGE") return l.sentPhoto;
    if (item.lastMessage?.messageType === "HEART") return l.sentHeart;
    return "...";
  };

  const myAvatarUri = resolveMediaUrl(user?.avatarUrl);
  const displayedList = activeTab === "primary" ? conversations : requests;

  const renderHeader = () => (
    <View>
      {/* 24h Notes Tray */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.notesTray}
      >
        {/* Own Note Bubble */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={openNoteModal}
          style={styles.noteCard}
        >
          <View
            style={[
              styles.noteBubble,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
              },
            ]}
          >
            <Text
              numberOfLines={2}
              style={{
                color: myNote ? theme.text : theme.secondaryText,
                fontSize: 11,
                textAlign: "center",
              }}
            >
              {myNote ? myNote.text : l.notePlaceholder}
            </Text>
          </View>
          <View style={styles.noteAvatarWrap}>
            {myAvatarUri ? (
              <Image source={{ uri: myAvatarUri }} style={styles.noteAvatar} />
            ) : (
              <View style={[styles.noteAvatar, { backgroundColor: theme.secondaryBg }]} />
            )}
            {!myNote && (
              <View
                style={[
                  styles.notePlusBadge,
                  { backgroundColor: theme.primary, borderColor: theme.bg },
                ]}
              >
                <Ionicons name="add" size={12} color="#fff" />
              </View>
            )}
          </View>
          <Text
            numberOfLines={1}
            style={[styles.noteUsername, { color: theme.secondaryText }]}
          >
            {l.yourNote}
          </Text>
        </TouchableOpacity>

        {/* Friends' Active Notes */}
        {notes.map((note) => {
          const uri = resolveMediaUrl(note.user.avatarUrl);
          return (
            <TouchableOpacity
              key={note.user.id}
              activeOpacity={0.8}
              onPress={() => startChatWith(note.user.id)}
              style={styles.noteCard}
            >
              <View
                style={[
                  styles.noteBubble,
                  {
                    backgroundColor: theme.elevated,
                    borderColor:
                      note.audience === "close_friends" ? theme.success : theme.border,
                  },
                ]}
              >
                <Text
                  numberOfLines={2}
                  style={{ color: theme.text, fontSize: 11, textAlign: "center" }}
                >
                  {note.text}
                </Text>
              </View>
              <View style={styles.noteAvatarWrap}>
                {uri ? (
                  <Image source={{ uri }} style={styles.noteAvatar} />
                ) : (
                  <View style={[styles.noteAvatar, { backgroundColor: theme.secondaryBg }]} />
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[styles.noteUsername, { color: theme.text }]}
              >
                {note.user.username}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Primary | Requests Segmented Tabs */}
      <View style={[styles.segmentBar, { borderBottomColor: theme.border }]}>
        <TouchableOpacity
          style={[
            styles.segmentTab,
            activeTab === "primary" && {
              borderBottomColor: theme.text,
              borderBottomWidth: 2,
            },
          ]}
          onPress={() => setActiveTab("primary")}
        >
          <Text
            style={[
              styles.segmentText,
              {
                color: activeTab === "primary" ? theme.text : theme.secondaryText,
                fontWeight: activeTab === "primary" ? "700" : "500",
              },
            ]}
          >
            {l.primary}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentTab,
            activeTab === "requests" && {
              borderBottomColor: theme.text,
              borderBottomWidth: 2,
            },
          ]}
          onPress={() => setActiveTab("requests")}
        >
          <View style={styles.segmentLabelRow}>
            <Text
              style={[
                styles.segmentText,
                {
                  color: activeTab === "requests" ? theme.text : theme.secondaryText,
                  fontWeight: activeTab === "requests" ? "700" : "500",
                },
              ]}
            >
              {l.requests}
            </Text>
            {requests.length > 0 && (
              <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                <Text style={styles.badgeText}>{requests.length}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen
        options={{
          title: t.messages,
          headerRight: () => (
            <TouchableOpacity onPress={() => setComposeOpen(true)} style={{ padding: 4 }}>
              <Ionicons name="create-outline" size={24} color={theme.text} />
            </TouchableOpacity>
          ),
        }}
      />

      <FlatList
        data={displayedList}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={load}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        ListEmptyComponent={
          !refreshing ? (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>
                {activeTab === "requests" ? l.noRequests : t.noMessages}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const members = Array.isArray(item.otherUsers)
            ? item.otherUsers
            : Array.isArray(item.participants)
            ? item.participants
            : [];
          const peer = members.find((p) => p.id !== user?.id) || members[0];
          const uri = resolveMediaUrl(peer?.avatarUrl);
          const previewText = formatPreview(item);

          return (
            <TouchableOpacity
              style={[styles.row, { borderBottomColor: theme.border }]}
              onPress={() => router.push(`/chat/${item.id}`)}
            >
              <View style={{ position: "relative" }}>
                {uri ? (
                  <Image source={{ uri }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                )}
                {peer?.isOnline && (
                  <View
                    style={{
                      position: "absolute",
                      right: 0,
                      bottom: 0,
                      width: 13,
                      height: 13,
                      borderRadius: 6.5,
                      backgroundColor: "#22c55e",
                      borderWidth: 2,
                      borderColor: theme.bg,
                    }}
                  />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {item.title || peer?.username || t.messages}
                </Text>
                <Text style={{ color: theme.secondaryText, fontSize: 13 }} numberOfLines={1}>
                  {previewText}
                </Text>
              </View>
              {activeTab === "requests" ? (
                <View style={styles.reqActions}>
                  <TouchableOpacity
                    style={[styles.reqBtn, { backgroundColor: theme.primaryButton }]}
                    onPress={() => handleRequestAction(item, "accept")}
                  >
                    <Text style={styles.reqBtnTextWhite}>{l.accept}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.reqBtn, { backgroundColor: theme.secondaryBg }]}
                    onPress={() => handleRequestAction(item, "delete")}
                  >
                    <Text style={[styles.reqBtnText, { color: theme.text }]}>{l.decline}</Text>
                  </TouchableOpacity>
                </View>
              ) : item.unreadCount && item.unreadCount > 0 ? (
                <View style={[styles.unreadDot, { backgroundColor: theme.primary }]} />
              ) : null}
            </TouchableOpacity>
          );
        }}
      />

      {/* Note Composer Modal */}
      <Modal
        visible={noteModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setNoteModalOpen(false)}
      >
        <View style={styles.noteModalOverlay}>
          <View
            style={[
              styles.noteModalSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(24, insets.bottom + 12),
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <TouchableOpacity onPress={() => setNoteModalOpen(false)}>
                <Text style={{ color: theme.text, fontSize: 15 }}>{t.cancel}</Text>
              </TouchableOpacity>
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: "700" }}>
                {myNote ? l.editNote : l.newNote}
              </Text>
              <TouchableOpacity
                disabled={!noteDraft.trim() || savingNote}
                onPress={handleSaveNote}
              >
                {savingNote ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Text
                    style={{
                      color: theme.primary,
                      fontSize: 15,
                      fontWeight: "700",
                      opacity: noteDraft.trim() ? 1 : 0.4,
                    }}
                  >
                    {l.shareNote}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.noteComposerBody}>
              <TextInput
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: theme.secondaryBg,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                placeholder={l.noteInputPlaceholder}
                placeholderTextColor={theme.secondaryText}
                maxLength={60}
                multiline
                autoFocus
                value={noteDraft}
                onChangeText={setNoteDraft}
              />
              <Text style={[styles.charCount, { color: theme.secondaryText }]}>
                {noteDraft.length}/60
              </Text>

              <View style={styles.audienceRow}>
                {(
                  [
                    { key: "mutual_followers", label: l.mutualFollowers },
                    { key: "close_friends", label: l.closeFriends },
                  ] as const
                ).map((opt) => {
                  const active = noteAudience === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => setNoteAudience(opt.key)}
                      style={[
                        styles.audiencePill,
                        {
                          backgroundColor: active
                            ? opt.key === "close_friends"
                              ? theme.success
                              : theme.primary
                            : theme.secondaryBg,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? "#fff" : theme.text,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {myNote && (
                <TouchableOpacity
                  onPress={handleDeleteNote}
                  disabled={savingNote}
                  style={[styles.deleteNoteBtn, { borderColor: theme.danger }]}
                >
                  <Text style={{ color: theme.danger, fontSize: 14, fontWeight: "600" }}>
                    {l.deleteNote}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* New Chat Compose Modal */}
      <Modal
        visible={composeOpen}
        animationType="slide"
        onRequestClose={() => setComposeOpen(false)}
      >
        <View
          style={[
            styles.modalContainer,
            {
              backgroundColor: theme.bg,
              paddingTop: Math.max(16, insets.top + 8),
              paddingBottom: insets.bottom,
            },
          ]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setComposeOpen(false)}>
              <Text style={{ color: theme.text, fontSize: 15 }}>{t.cancel}</Text>
            </TouchableOpacity>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: "700" }}>{t.messages}</Text>
            <View style={{ width: 44 }} />
          </View>
          <TextInput
            style={[
              styles.searchInput,
              { backgroundColor: theme.secondaryBg, color: theme.text },
            ]}
            placeholder={t.searchPlaceholder}
            placeholderTextColor={theme.secondaryText}
            autoCapitalize="none"
            autoFocus
            value={query}
            onChangeText={setQuery}
          />
          <FlatList
            data={results}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
            keyExtractor={(u) => u.id}
            ListEmptyComponent={
              query.trim().length > 0 && !searching ? (
                <View style={styles.empty}>
                  <Text style={{ color: theme.secondaryText }}>{t.noResults}</Text>
                </View>
              ) : null
            }
            renderItem={({ item }) => {
              const uri = resolveMediaUrl(item.avatarUrl);
              return (
                <TouchableOpacity
                  style={[styles.row, { borderBottomColor: theme.border }]}
                  onPress={() => startChatWith(item.id)}
                >
                  {uri ? (
                    <Image source={{ uri }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                  )}
                  <View>
                    <Text style={[styles.name, { color: theme.text }]}>{item.username}</Text>
                    <Text style={{ color: theme.secondaryText, fontSize: 13 }}>{item.fullName}</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  notesTray: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 14,
  },
  noteCard: {
    width: 78,
    alignItems: "center",
  },
  noteBubble: {
    minHeight: 30,
    maxWidth: 78,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: -8,
    zIndex: 2,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  noteAvatarWrap: {
    position: "relative",
  },
  noteAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  notePlusBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  noteUsername: {
    fontSize: 11,
    marginTop: 5,
    textAlign: "center",
  },
  segmentBar: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
  },
  segmentTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
  },
  segmentLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  segmentText: {
    fontSize: 14,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    justifyContent: "center",
    alignItems: "center",
  },
  badgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
  },
  empty: { paddingTop: 100, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderBottomWidth: 0.5 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  name: { fontSize: 15, fontWeight: "600", marginBottom: 2 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  reqActions: { flexDirection: "row", gap: 6 },
  reqBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  reqBtnTextWhite: { color: "#fff", fontSize: 12, fontWeight: "600" },
  reqBtnText: { fontSize: 12, fontWeight: "600" },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
  },
  searchInput: { margin: 14, height: 40, borderRadius: 10, paddingHorizontal: 14, fontSize: 15 },
  noteModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  noteModalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  noteComposerBody: {
    padding: 16,
    gap: 12,
  },
  noteInput: {
    minHeight: 84,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  charCount: {
    fontSize: 12,
    textAlign: "right",
    marginTop: -6,
  },
  audienceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  audiencePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  deleteNoteBtn: {
    marginTop: 4,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
