import React, { useEffect, useState, useCallback } from "react";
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
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, Stack } from "expo-router";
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
}

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [uploading, setUploading] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!id) return;
    const { ok, data } = await apiFetch<{ messages?: ChatMessage[] }>(
      `/api/conversations/${id}/messages`
    );
    if (ok && Array.isArray(data.messages)) {
      setMessages(data.messages);
    }
  }, [id]);

  useEffect(() => {
    loadMessages();
    const timer = setInterval(loadMessages, 4000);
    return () => clearInterval(timer);
  }, [loadMessages]);

  const sendText = async () => {
    if (!id || !draft.trim()) return;
    const content = draft.trim();
    setDraft("");
    const { ok, data } = await apiFetch<{ message?: ChatMessage }>(
      `/api/conversations/${id}/messages`,
      {
        method: "POST",
        body: JSON.stringify({ content, messageType: "TEXT" }),
      }
    );
    if (ok && data.message) {
      setMessages((prev) => [...prev, data.message!]);
    }
  };

  const sendPhoto = async () => {
    if (!id || uploading) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const a = res.assets[0];
      const uploaded = await uploadMediaNative(a.uri, a.mimeType || "image/jpeg");
      const sent = await apiFetch<{ message?: ChatMessage }>(
        `/api/conversations/${id}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ mediaUrl: uploaded.url, messageType: "IMAGE" }),
        }
      );
      if (sent.ok && sent.data.message) {
        setMessages((prev) => [...prev, sent.data.message!]);
      }
    } finally {
      setUploading(false);
    }
  };

  const confirmUnsend = (msg: ChatMessage) => {
    if (msg.senderId !== user?.id) return;
    Alert.alert(t.deleteAction, "", [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const { ok } = await apiFetch(`/api/messages/${msg.id}`, { method: "DELETE" });
          if (ok) setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={84}
    >
      <Stack.Screen options={{ title: t.messages }} />
      <FlatList
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 14, gap: 8 }}
        renderItem={({ item }) => {
          const isMine = item.senderId === user?.id;
          return (
            <TouchableOpacity
              onLongPress={() => confirmUnsend(item)}
              activeOpacity={0.85}
              style={[
                styles.bubble,
                {
                  alignSelf: isMine ? "flex-end" : "flex-start",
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
                  {item.content || "..."}
                </Text>
              )}
            </TouchableOpacity>
          );
        }}
      />

      <View style={[styles.composer, { borderTopColor: theme.border }]}>
        <TouchableOpacity onPress={sendPhoto} disabled={uploading} style={{ padding: 6 }}>
          <Ionicons name="image-outline" size={24} color={theme.text} />
        </TouchableOpacity>
        <TextInput
          style={[styles.input, { borderColor: theme.border, color: theme.text }]}
          placeholder={t.messages}
          placeholderTextColor={theme.secondaryText}
          value={draft}
          onChangeText={setDraft}
        />
        <TouchableOpacity onPress={sendText} disabled={!draft.trim()}>
          <Text style={{ color: theme.primary, fontWeight: "700", paddingHorizontal: 8 }}>
            {t.postAction}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bubble: { maxWidth: "78%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, overflow: "hidden" },
  photo: { width: 200, height: 200, borderRadius: 12 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderTopWidth: 0.5 },
  input: { flex: 1, height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
});
