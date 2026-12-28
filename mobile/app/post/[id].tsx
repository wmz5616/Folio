import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface CommentRow {
  id: string;
  content: string;
  author: { id: string; username: string; avatarUrl: string };
}

interface PostDetail {
  id: string;
  caption: string | null;
  location: string | null;
  likeCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  author: { id: string; username: string; avatarUrl: string };
  media: Array<{ id: string; mediaUrl: string }>;
}

const W = Dimensions.get("window").width;

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    const [pRes, cRes] = await Promise.all([
      apiFetch<{ post?: PostDetail }>(`/api/posts/${id}`),
      apiFetch<{ comments?: CommentRow[] }>(`/api/posts/${id}/comments`),
    ]);
    if (pRes.ok && pRes.data.post) {
      setPost(pRes.data.post);
      setEditCaption(pRes.data.post.caption || "");
    }
    if (cRes.ok && Array.isArray(cRes.data.comments)) {
      setComments(cRes.data.comments);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const sendComment = async () => {
    if (!id || !draft.trim()) return;
    const content = draft.trim();
    setDraft("");
    const { ok, data } = await apiFetch<{ comment?: CommentRow }>(`/api/posts/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
    if (ok && data.comment) {
      setComments((prev) => [...prev, data.comment!]);
    }
  };

  const deleteComment = async (commentId: string) => {
    const { ok } = await apiFetch(`/api/comments/${commentId}`, { method: "DELETE" });
    if (ok) setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const saveEdit = async () => {
    if (!post) return;
    const { ok, data } = await apiFetch<{ post?: PostDetail }>(`/api/posts/${post.id}`, {
      method: "PATCH",
      body: JSON.stringify({ caption: editCaption }),
    });
    if (ok && data.post) setPost(data.post);
    setEditing(false);
  };

  const toggleLike = async () => {
    if (!post) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPost((p) =>
      p
        ? {
            ...p,
            isLiked: !p.isLiked,
            likeCount: Math.max(0, p.likeCount + (p.isLiked ? -1 : 1)),
          }
        : null
    );
    await apiFetch(`/api/posts/${post.id}/like`, { method: "POST" });
  };

  const toggleBookmark = async () => {
    if (!post) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPost((p) => (p ? { ...p, isBookmarked: !p.isBookmarked } : null));
    await apiFetch(`/api/posts/${post.id}/bookmark`, { method: "POST" });
  };

  const deletePost = () => {
    if (!post) return;
    Alert.alert(t.deleteAction, "", [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const { ok } = await apiFetch(`/api/posts/${post.id}`, { method: "DELETE" });
          if (ok) router.back();
        },
      },
    ]);
  };

  const isAuthor = Boolean(user && post && user.id === post.author.id);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={84}
    >
      <Stack.Screen
        options={{
          title: post?.author.username || t.posts,
          headerRight: isAuthor
            ? () => (
                <View style={{ flexDirection: "row", gap: 14 }}>
                  <TouchableOpacity onPress={() => setEditing((v) => !v)}>
                    <Text style={{ color: theme.primary, fontWeight: "600" }}>{t.editPost}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={deletePost}>
                    <Text style={{ color: theme.danger, fontWeight: "600" }}>{t.deleteAction}</Text>
                  </TouchableOpacity>
                </View>
              )
            : undefined,
        }}
      />

      <FlatList
        data={comments}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={
          post ? (
            <View>
              {post.media.length > 0 ? (
                <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
                  {post.media.map((m) => (
                    <Image
                      key={m.id}
                      source={{ uri: resolveMediaUrl(m.mediaUrl) }}
                      style={styles.media}
                    />
                  ))}
                </ScrollView>
              ) : null}
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <TouchableOpacity onPress={toggleLike}>
                    <Ionicons
                      name={post.isLiked ? "heart" : "heart-outline"}
                      size={26}
                      color={post.isLiked ? "#ff3040" : theme.text}
                    />
                  </TouchableOpacity>
                  <Text style={{ color: theme.text, fontWeight: "600", fontSize: 14 }}>
                    {post.likeCount} {t.likes}
                  </Text>
                </View>
                <TouchableOpacity onPress={toggleBookmark}>
                  <Ionicons
                    name={post.isBookmarked ? "bookmark" : "bookmark-outline"}
                    size={24}
                    color={theme.text}
                  />
                </TouchableOpacity>
              </View>
              <View style={styles.captionBox}>
                {editing ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      style={[
                        styles.editInput,
                        { borderColor: theme.border, color: theme.text, backgroundColor: theme.elevated },
                      ]}
                      multiline
                      value={editCaption}
                      onChangeText={setEditCaption}
                    />
                    <TouchableOpacity
                      style={[styles.saveBtn, { backgroundColor: theme.primaryButton }]}
                      onPress={saveEdit}
                    >
                      <Text style={{ color: "#fff", fontWeight: "600" }}>{t.saveChanges}</Text>
                    </TouchableOpacity>
                  </View>
                ) : post.caption ? (
                  <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20 }}>
                    <Text style={{ fontWeight: "700" }}>{post.author.username} </Text>
                    {post.caption}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const canDel = user && (user.id === item.author.id || isAuthor);
          return (
            <View style={[styles.commentRow, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontSize: 14 }}>
                  <Text style={{ fontWeight: "700" }}>{item.author.username} </Text>
                  {item.content}
                </Text>
              </View>
              {canDel && (
                <TouchableOpacity onPress={() => deleteComment(item.id)}>
                  <Ionicons name="trash-outline" size={16} color={theme.danger} />
                </TouchableOpacity>
              )}
            </View>
          );
        }}
      />

      <View style={[styles.composer, { borderTopColor: theme.border, backgroundColor: theme.bg }]}>
        <TextInput
          style={[styles.input, { borderColor: theme.border, color: theme.text }]}
          placeholder={t.addComment}
          placeholderTextColor={theme.secondaryText}
          value={draft}
          onChangeText={setDraft}
        />
        <TouchableOpacity onPress={sendComment} disabled={!draft.trim()}>
          <Text style={[styles.sendText, { color: theme.primary, opacity: draft.trim() ? 1 : 0.4 }]}>
            {t.postAction}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  media: { width: W, height: W, backgroundColor: "#161b22" },
  captionBox: { padding: 14 },
  editInput: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 72, textAlignVertical: "top" },
  saveBtn: { height: 38, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  commentRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 0.5 },
  composer: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderTopWidth: 0.5 },
  input: { flex: 1, height: 40, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, fontSize: 14 },
  sendText: { fontSize: 14, fontWeight: "700", paddingHorizontal: 6 },
});
