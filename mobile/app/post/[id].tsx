import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface CommentRow {
  id: string;
  parentId?: string | null;
  content: string;
  likeCount: number;
  isLiked: boolean;
  replyCount?: number;
  author: { id: string; username: string; avatarUrl: string };
  replies?: CommentRow[];
}

interface PostDetail {
  id: string;
  caption: string | null;
  location: string | null;
  likeCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  author: { id: string; username: string; avatarUrl: string };
  media: Array<{ id: string; mediaUrl: string; thumbnailUrl?: string | null }>;
}

const TOKEN_REGEX = /(#[a-zA-Z0-9_\u4e00-\u9fa5]+|@[a-zA-Z0-9._]+)/g;

function RichTokens({ text }: { text: string }) {
  const router = useRouter();
  const { theme } = useTheme();
  const parts = text.split(TOKEN_REGEX);

  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("#") && part.length > 1) {
          const tag = part.slice(1).toLowerCase();
          return (
            <Text
              key={`tag-${idx}`}
              style={{ color: theme.primary, fontWeight: "500" }}
              onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)}
            >
              {part}
            </Text>
          );
        }
        if (part.startsWith("@") && part.length > 1) {
          const username = part.slice(1);
          return (
            <Text
              key={`mention-${idx}`}
              style={{ color: theme.primary, fontWeight: "500" }}
              onPress={() => router.push(`/user/${encodeURIComponent(username)}`)}
            >
              {part}
            </Text>
          );
        }
        return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
      })}
    </>
  );
}

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<{ parentId: string; username: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState("");
  const inputRef = useRef<TextInput>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (!id) return;
    if (isRefresh) setRefreshing(true);
    try {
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
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    load(false);
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    };
  }, [load]);

  const startReply = (parentId: string, username: string) => {
    setReplyTarget({ parentId, username });
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => inputRef.current?.focus(), 50);
  };

  const sendComment = async () => {
    if (!id || !draft.trim()) return;
    const content = draft.trim();
    const activeReply = replyTarget;
    setDraft("");
    setReplyTarget(null);

    const payload: { content: string; parentId?: string } = { content };
    if (activeReply) {
      payload.parentId = activeReply.parentId;
    }

    const { ok, data } = await apiFetch<{ comment?: CommentRow; error?: string }>(
      `/api/posts/${id}/comments`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    if (ok && data.comment) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const created = data.comment;
      if (activeReply) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === activeReply.parentId
              ? {
                  ...c,
                  replyCount: (c.replyCount ?? c.replies?.length ?? 0) + 1,
                  replies: [...(c.replies || []), created],
                }
              : c
          )
        );
      } else {
        setComments((prev) => [...prev, created]);
      }
    } else {
      setDraft(content);
      setReplyTarget(activeReply);
      Alert.alert(t.errorTitle, data.error || t.sendFailed);
    }
  };

  const toggleCommentLike = async (commentId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const updateRow = (c: CommentRow): CommentRow => {
      if (c.id === commentId) {
        return {
          ...c,
          isLiked: !c.isLiked,
          likeCount: Math.max(0, (c.likeCount ?? 0) + (c.isLiked ? -1 : 1)),
        };
      }
      if (c.replies && c.replies.length > 0) {
        return { ...c, replies: c.replies.map(updateRow) };
      }
      return c;
    };
    setComments((prev) => prev.map(updateRow));

    const { ok, data } = await apiFetch<{ isLiked?: boolean; likeCount?: number }>(
      `/api/comments/${commentId}/like`,
      { method: "POST" }
    );
    if (ok && typeof data.isLiked === "boolean" && typeof data.likeCount === "number") {
      const syncRow = (c: CommentRow): CommentRow => {
        if (c.id === commentId) {
          return { ...c, isLiked: data.isLiked!, likeCount: data.likeCount! };
        }
        if (c.replies && c.replies.length > 0) {
          return { ...c, replies: c.replies.map(syncRow) };
        }
        return c;
      };
      setComments((prev) => prev.map(syncRow));
    }
  };

  const deleteComment = async (commentId: string) => {
    const { ok, data } = await apiFetch<{ error?: string }>(`/api/comments/${commentId}`, {
      method: "DELETE",
    });
    if (ok) {
      setComments((prev) =>
        prev
          .filter((c) => c.id !== commentId)
          .map((c) =>
            c.replies && c.replies.some((r) => r.id === commentId)
              ? {
                  ...c,
                  replyCount: Math.max(0, (c.replyCount ?? c.replies.length) - 1),
                  replies: c.replies.filter((r) => r.id !== commentId),
                }
              : c
          )
      );
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const saveEdit = async () => {
    if (!post) return;
    const { ok, data } = await apiFetch<{ post?: PostDetail; error?: string }>(
      `/api/posts/${post.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ caption: editCaption }),
      }
    );
    if (ok && data.post) {
      setPost(data.post);
      setEditing(false);
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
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
    Alert.alert(t.deleteAction, t.deletePostConfirm, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const { ok, data } = await apiFetch<{ error?: string }>(`/api/posts/${post.id}`, {
            method: "DELETE",
          });
          if (ok) {
            router.back();
          } else {
            Alert.alert(t.errorTitle, data.error || t.actionFailed);
          }
        },
      },
    ]);
  };

  const isAuthor = Boolean(user && post && user.id === post.author.id);

  const renderCommentItem = (comment: CommentRow, topLevelParentId: string, isReply = false) => {
    const canDel = Boolean(user && (user.id === comment.author.id || isAuthor));
    const avatarUri = resolveMediaUrl(comment.author.avatarUrl);
    const likeCount = comment.likeCount ?? 0;

    return (
      <View
        key={comment.id}
        style={[
          isReply ? styles.replyRow : styles.commentRow,
          isReply
            ? { borderLeftColor: theme.border }
            : { borderBottomColor: theme.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.push(`/user/${encodeURIComponent(comment.author.username)}`)}
        >
          {avatarUri ? (
            <Image
              source={{ uri: avatarUri }}
              style={isReply ? styles.replyAvatar : styles.commentAvatar}
            />
          ) : (
            <View
              style={[
                isReply ? styles.replyAvatar : styles.commentAvatar,
                { backgroundColor: theme.secondaryBg },
              ]}
            />
          )}
        </TouchableOpacity>

        <View style={styles.commentBody}>
          <Text style={{ color: theme.text, fontSize: 14, lineHeight: 19 }}>
            <Text
              style={{ fontWeight: "700" }}
              onPress={() => router.push(`/user/${encodeURIComponent(comment.author.username)}`)}
            >
              {comment.author.username}{" "}
            </Text>
            <RichTokens text={comment.content} />
          </Text>

          <View style={styles.commentMetaRow}>
            {likeCount > 0 ? (
              <Text style={[styles.metaActionText, { color: theme.secondaryText }]}>
                {likeCount} {t.likes}
              </Text>
            ) : null}
            <TouchableOpacity
              onPress={() => startReply(topLevelParentId, comment.author.username)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={[styles.metaActionText, { color: theme.secondaryText }]}>
                {t.replyAction}
              </Text>
            </TouchableOpacity>
            {canDel && (
              <TouchableOpacity
                onPress={() => deleteComment(comment.id)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Text style={[styles.metaActionText, { color: theme.danger }]}>
                  {t.deleteAction}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={styles.commentLikeBtn}
          onPress={() => toggleCommentLike(comment.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons
            name={comment.isLiked ? "heart" : "heart-outline"}
            size={17}
            color={comment.isLiked ? theme.danger : theme.secondaryText}
          />
          {likeCount > 0 ? (
            <Text style={[styles.commentLikeCount, { color: theme.secondaryText }]}>
              {likeCount}
            </Text>
          ) : null}
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 76}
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        ListHeaderComponent={
          post ? (
            <View>
              {Array.isArray(post.media) && post.media.length > 0 ? (
                <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
                  {post.media.map((m) => (
                    <Image
                      key={m.id}
                      source={{ uri: resolveMediaUrl(m.thumbnailUrl || m.mediaUrl) }}
                      style={{ width: W, height: W, backgroundColor: theme.secondaryBg }}
                    />
                  ))}
                </ScrollView>
              ) : null}
              <View style={styles.postActionsRow}>
                <View style={styles.postActionsLeft}>
                  <TouchableOpacity onPress={toggleLike}>
                    <Ionicons
                      name={post.isLiked ? "heart" : "heart-outline"}
                      size={26}
                      color={post.isLiked ? theme.danger : theme.text}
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
              <View style={[styles.captionBox, { borderBottomColor: theme.border }]}>
                {editing ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      style={[
                        styles.editInput,
                        {
                          borderColor: theme.border,
                          color: theme.text,
                          backgroundColor: theme.elevated,
                        },
                      ]}
                      multiline
                      placeholder={t.captionPlaceholder}
                      placeholderTextColor={theme.secondaryText}
                      value={editCaption}
                      onChangeText={setEditCaption}
                    />
                    <TouchableOpacity
                      style={[styles.saveBtn, { backgroundColor: theme.primaryButton }]}
                      onPress={saveEdit}
                    >
                      <Text style={{ color: "#ffffff", fontWeight: "600" }}>{t.saveChanges}</Text>
                    </TouchableOpacity>
                  </View>
                ) : post.caption ? (
                  <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20 }}>
                    <Text
                      style={{ fontWeight: "700" }}
                      onPress={() =>
                        router.push(`/user/${encodeURIComponent(post.author.username)}`)
                      }
                    >
                      {post.author.username}{" "}
                    </Text>
                    <RichTokens text={post.caption} />
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <View>
            {renderCommentItem(item, item.id, false)}
            {item.replies && item.replies.length > 0 ? (
              <View style={styles.repliesContainer}>
                {item.replies.map((reply) => renderCommentItem(reply, item.id, true))}
              </View>
            ) : null}
          </View>
        )}
      />

      {replyTarget ? (
        <View
          style={[
            styles.replyBanner,
            { backgroundColor: theme.secondaryBg, borderTopColor: theme.border },
          ]}
        >
          <Text style={[styles.replyBannerText, { color: theme.secondaryText }]} numberOfLines={1}>
            {t.replyingTo}{" "}
            <Text style={{ color: theme.text, fontWeight: "700" }}>@{replyTarget.username}</Text>
          </Text>
          <TouchableOpacity
            onPress={() => setReplyTarget(null)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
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
        <TextInput
          ref={inputRef}
          style={[
            styles.input,
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
          ]}
          placeholder={
            replyTarget ? `${t.replyingTo} @${replyTarget.username}...` : t.addComment
          }
          placeholderTextColor={theme.secondaryText}
          value={draft}
          onChangeText={setDraft}
          returnKeyType="send"
          onSubmitEditing={sendComment}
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
  postActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  postActionsLeft: { flexDirection: "row", alignItems: "center", gap: 14 },
  captionBox: { padding: 14, borderBottomWidth: 0.5 },
  editInput: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 72, textAlignVertical: "top" },
  saveBtn: { height: 38, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  commentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 0.5,
  },
  repliesContainer: {
    paddingLeft: 42,
    paddingRight: 14,
    paddingBottom: 6,
  },
  replyRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    paddingLeft: 10,
    paddingVertical: 8,
    borderLeftWidth: 1.5,
  },
  commentAvatar: { width: 32, height: 32, borderRadius: 16, marginTop: 2 },
  replyAvatar: { width: 26, height: 26, borderRadius: 13, marginTop: 2 },
  commentBody: { flex: 1, gap: 4 },
  commentMetaRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 2 },
  metaActionText: { fontSize: 12, fontWeight: "600" },
  commentLikeBtn: { alignItems: "center", justifyContent: "center", paddingTop: 2, minWidth: 26 },
  commentLikeCount: { fontSize: 11, marginTop: 2 },
  replyBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 0.5,
  },
  replyBannerText: { fontSize: 13, flex: 1, marginRight: 8 },
  composer: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderTopWidth: 0.5 },
  input: { flex: 1, height: 40, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, fontSize: 14 },
  sendText: { fontSize: 14, fontWeight: "700", paddingHorizontal: 6 },
});
