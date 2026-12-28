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
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface ConversationItem {
  id: string;
  title?: string | null;
  participants: Array<{ id: string; username: string; fullName: string; avatarUrl: string }>;
  lastMessage?: { content: string | null } | null;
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
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUser[]>([]);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { ok, data } = await apiFetch<{ conversations?: ConversationItem[] }>("/api/conversations");
    if (ok && Array.isArray(data.conversations)) {
      setConversations(data.conversations);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!composeOpen) return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{ users?: SearchUser[] }>(
        `/api/search?q=${encodeURIComponent(q)}`
      );
      if (ok && Array.isArray(data.users)) {
        setResults(data.users.filter((u) => u.id !== user?.id));
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query, composeOpen, user?.id]);

  const startChatWith = async (targetUserId: string) => {
    setComposeOpen(false);
    setQuery("");
    const { ok, data } = await apiFetch<{ conversation?: { id: string } }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ participantIds: [targetUserId] }),
    });
    if (ok && data.conversation?.id) {
      router.push(`/chat/${data.conversation.id}`);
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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={load} tintColor={theme.text} />
        }
        ListEmptyComponent={
          !refreshing ? (
            <View style={styles.empty}>
              <Text style={{ color: theme.secondaryText }}>{t.noMessages}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const peer = item.participants.find((p) => p.id !== user?.id) || item.participants[0];
          const uri = resolveMediaUrl(peer?.avatarUrl);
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
                  {item.lastMessage?.content || "..."}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={composeOpen} animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <View style={[styles.modalContainer, { backgroundColor: theme.bg }]}>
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
            keyExtractor={(u) => u.id}
            renderItem={({ item }) => {
              const uri = resolveMediaUrl(item.avatarUrl);
              return (
                <TouchableOpacity style={styles.row} onPress={() => startChatWith(item.id)}>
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
  modalContainer: { flex: 1, paddingTop: 48 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 0.5 },
  searchInput: { margin: 14, height: 40, borderRadius: 10, paddingHorizontal: 14, fontSize: 15 },
});
