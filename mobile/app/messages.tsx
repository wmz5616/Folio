import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  TextInput,
  Modal,
  StyleSheet,
  RefreshControl,
  Alert,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface PeerUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
}

interface ConversationItem {
  id: string;
  title?: string | null;
  otherUsers?: PeerUser[];
  participants?: PeerUser[];
  lastMessage?: { content: string | null; messageType?: string | null } | null;
}

interface SearchUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
}

export default function MessagesInboxScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchUser[]>([]);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { ok, data } = await apiFetch<{ conversations?: ConversationItem[] }>(
        "/api/conversations"
      );
      if (ok && Array.isArray(data.conversations)) {
        setConversations(data.conversations);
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
        data={conversations}
        keyExtractor={(c) => c.id}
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
              <Text style={{ color: theme.secondaryText }}>{t.noMessages}</Text>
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
          const previewText =
            item.lastMessage?.content ||
            (item.lastMessage?.messageType === "POST_SHARE" ? t.sharedPost : "...");

          return (
            <TouchableOpacity
              style={[styles.row, { borderBottomColor: theme.border }]}
              onPress={() => router.push(`/chat/${item.id}`)}
            >
              {uri ? (
                <Image source={{ uri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: theme.text }]}>
                  {item.title || peer?.username || t.messages}
                </Text>
                <Text style={{ color: theme.secondaryText, fontSize: 13 }} numberOfLines={1}>
                  {previewText}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={composeOpen} animationType="slide" onRequestClose={() => setComposeOpen(false)}>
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
  empty: { paddingTop: 120, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderBottomWidth: 0.5 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  name: { fontSize: 15, fontWeight: "600", marginBottom: 2 },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 0.5,
  },
  searchInput: { margin: 14, height: 40, borderRadius: 10, paddingHorizontal: 14, fontSize: 15 },
});
