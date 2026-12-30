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
  Animated,
  Modal,
  Pressable,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Video, ResizeMode } from "expo-av";
import * as Haptics from "expo-haptics";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { formatRelativeTime } from "@/lib/i18n";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { SharePostSheet } from "@/components/SharePostSheet";

interface CommentRow {
  id: string;
  parentId?: string | null;
  content: string;
  createdAt?: string;
  likeCount: number;
  isLiked: boolean;
  replyCount?: number;
  author: { id: string; username: string; avatarUrl: string; isVerified?: boolean };
  isPinned?: boolean;
  replies?: CommentRow[];
}

interface PostDetail {
  id: string;
  caption: string | null;
  location: string | null;
  createdAt?: string;
  likeCount: number;
  commentCount?: number;
  repostCount?: number;
  shareCount?: number;
  isLiked: boolean;
  isReposted?: boolean;
  isBookmarked: boolean;
  author: { id: string; username: string; avatarUrl: string; isVerified?: boolean };
  media: Array<{
    id: string;
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType?: "IMAGE" | "VIDEO";
  }>;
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
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentSort, setCommentSort] = useState<"top" | "newest">("top");
  const [refreshing, setRefreshing] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<{ parentId: string; username: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;

  const load = useCallback(
    async (isRefresh = false) => {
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
    },
    [id]
  );

  useEffect(() => {
    load(false);
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, [load]);

  const triggerHeartBurst = () => {
    heartScale.setValue(0.3);
    heartOpacity.setValue(1);
    Animated.sequence([
      Animated.spring(heartScale, { toValue: 1.15, useNativeDriver: true, friction: 4 }),
      Animated.timing(heartOpacity, { toValue: 0, duration: 320, delay: 220, useNativeDriver: true }),
    ]).start();
  };

  const toggleLike = async (forceLike = false) => {
    if (!post) return;
    if (forceLike && post.isLiked) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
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

  const toggleRepost = async () => {
    if (!post) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const prevReposted = Boolean(post.isReposted);
    const prevCount = post.repostCount ?? 0;
    const nextReposted = !prevReposted;
    setPost((p) =>
      p
        ? {
            ...p,
            isReposted: nextReposted,
            repostCount: Math.max(0, prevCount + (nextReposted ? 1 : -1)),
          }
        : null
    );
    const { ok, data } = await apiFetch<{ isReposted?: boolean; repostCount?: number }>(
      `/api/posts/${post.id}/repost`,
      { method: "POST" }
    );
    if (ok && typeof data.isReposted === "boolean") {
      setPost((p) =>
        p
          ? {
              ...p,
              isReposted: data.isReposted,
              repostCount: Number(data.repostCount ?? 0),
            }
          : null
      );
    } else if (!ok) {
      setPost((p) =>
        p ? { ...p, isReposted: prevReposted, repostCount: prevCount } : null
      );
    }
  };

  const handleMediaPress = (isVideo: boolean) => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      triggerHeartBurst();
      void toggleLike(true);
      return;
    }
    lastTapRef.current = now;
    if (isVideo) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        setPaused((prev) => !prev);
        tapTimerRef.current = null;
      }, 260);
    }
  };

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
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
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

  const confirmDeleteComment = (commentId: string) => {
    Alert.alert(t.deleteAction, t.deleteCommentConfirm, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deleteAction,
        style: "destructive",
        onPress: async () => {
          const { ok, data } = await apiFetch<{ error?: string }>(`/api/comments/${commentId}`, {
            method: "DELETE",
          });
          if (ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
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
        },
      },
    ]);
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

  const toggleBookmark = async () => {
    if (!post) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    setPost((p) => (p ? { ...p, isBookmarked: !p.isBookmarked } : null));
    await apiFetch(`/api/posts/${post.id}/bookmark`, { method: "POST" });
  };

  const deletePost = () => {
    if (!post) return;
    setOptionsOpen(false);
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
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
            router.back();
          } else {
            Alert.alert(t.errorTitle, data.error || t.actionFailed);
          }
        },
      },
    ]);
  };

  const isAuthor = Boolean(user && post && user.id === post.author.id);
  const mediaList = Array.isArray(post?.media) ? post.media : [];
  const activeMedia = mediaList[slideIdx];
  const isCurrentSlideVideo = activeMedia?.mediaType === "VIDEO";
  const relTime = formatRelativeTime(post?.createdAt, locale);

  const [translations, setTranslations] = useState<
    Record<string, { text: string; show: boolean; loading?: boolean }>
  >({});
  const QUICK_EMOJIS = ["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂"];

  const handleToggleTranslate = async (commentId: string, originalText: string) => {
    const existing = translations[commentId];
    if (existing?.loading) return;
    if (existing?.text) {
      setTranslations((prev) => ({
        ...prev,
        [commentId]: { ...prev[commentId], show: !prev[commentId].show },
      }));
      return;
    }
    setTranslations((prev) => ({
      ...prev,
      [commentId]: { text: "", show: false, loading: true },
    }));
    try {
      const { ok, data } = await apiFetch<{ translatedText?: string }>("/api/translate", {
        method: "POST",
        body: JSON.stringify({ text: originalText, targetLang: locale }),
      });
      if (!ok || !data.translatedText) {
        setTranslations((prev) => {
          const next = { ...prev };
          delete next[commentId];
          return next;
        });
        return;
      }
      setTranslations((prev) => ({
        ...prev,
        [commentId]: { text: data.translatedText!, show: true, loading: false },
      }));
    } catch {
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  };

  const togglePinComment = async (commentId: string) => {
    const { ok, data } = await apiFetch<{ isPinned?: boolean }>(
      `/api/comments/${commentId}/pin`,
      { method: "PATCH" }
    );
    if (ok) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
      setComments((prev) =>
        prev
          .map((c) => (c.id === commentId ? { ...c, isPinned: Boolean(data.isPinned) } : c))
          .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)))
      );
    }
  };

  const openCommentActions = (comment: CommentRow, isReply: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
    const isEn = locale === "en";
    const canDel = Boolean(user && (user.id === comment.author.id || isAuthor));
    const buttons: Array<{ text: string; style?: "cancel" | "destructive" | "default"; onPress?: () => void }> = [];

    if (isAuthor && !isReply) {
      buttons.push({
        text: comment.isPinned
          ? isEn ? "Unpin comment" : "取消置顶"
          : isEn ? "Pin comment" : "置顶评论",
        onPress: () => togglePinComment(comment.id),
      });
    }
    buttons.push({
      text: translations[comment.id]?.show
        ? isEn ? "See original" : "查看原文"
        : isEn ? "See translation" : "查看翻译",
      onPress: () => void handleToggleTranslate(comment.id, comment.content),
    });
    buttons.push({
      text: isEn ? "Report" : "举报",
      onPress: () => {
        const submitReport = async (reason: string) => {
          const { ok } = await apiFetch("/api/reports", {
            method: "POST",
            body: JSON.stringify({
              targetType: "COMMENT",
              targetId: comment.id,
              reason,
            }),
          });
          Alert.alert(
            ok ? (isEn ? "Reported" : "已提交审核") : t.errorTitle,
            ok
              ? isEn
                ? "Your report has been submitted for review."
                : "我们已收到你的举报并提交审核。"
              : t.actionFailed
          );
        };
        Alert.alert(isEn ? "Report reason" : "选择举报原因", undefined, [
          { text: isEn ? "Spam" : "垃圾信息或广告", onPress: () => void submitReport("SPAM") },
          {
            text: isEn ? "Inappropriate" : "不当或冒犯性内容",
            onPress: () => void submitReport("INAPPROPRIATE"),
          },
          { text: isEn ? "Fraud" : "欺诈或误导信息", onPress: () => void submitReport("FRAUD") },
          { text: t.cancel, style: "cancel" },
        ]);
      },
    });
    if (canDel) {
      buttons.push({
        text: t.deleteAction,
        style: "destructive",
        onPress: () => confirmDeleteComment(comment.id),
      });
    }
    buttons.push({ text: t.cancel, style: "cancel" });

    Alert.alert(
      `@${comment.author.username}`,
      comment.content,
      buttons
    );
  };

  const renderCommentItem = (comment: CommentRow, topLevelParentId: string, isReply = false) => {
    const avatarUri = resolveMediaUrl(comment.author.avatarUrl);
    const likeCount = comment.likeCount ?? 0;

    return (
      <TouchableOpacity
        key={comment.id}
        activeOpacity={0.85}
        onLongPress={() => openCommentActions(comment, isReply)}
        delayLongPress={380}
        style={[
          isReply ? styles.replyRow : styles.commentRow,
          isReply ? { borderLeftColor: theme.border } : { borderBottomColor: theme.border },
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
            {comment.isPinned ? (
              <Text style={{ color: theme.secondaryText, fontSize: 11 }}>
                📌 {locale === "en" ? "Pinned " : "已置顶 "}
              </Text>
            ) : null}
            <RichTokens
              text={
                translations[comment.id]?.show && translations[comment.id]?.text
                  ? translations[comment.id].text
                  : comment.content
              }
            />
          </Text>

          <View style={styles.commentMetaRow}>
            {comment.createdAt ? (
              <Text style={[styles.metaActionText, { color: theme.secondaryText, fontWeight: "400" }]}>
                {formatRelativeTime(comment.createdAt, locale)}
              </Text>
            ) : null}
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
            <TouchableOpacity
              onPress={() => void handleToggleTranslate(comment.id, comment.content)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={[styles.metaActionText, { color: theme.secondaryText }]}>
                {translations[comment.id]?.loading
                  ? "..."
                  : translations[comment.id]?.show
                    ? locale === "en"
                      ? "See original"
                      : "查看原文"
                    : locale === "en"
                      ? "See translation"
                      : "查看翻译"}
              </Text>
            </TouchableOpacity>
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
      </TouchableOpacity>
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
          headerRight: post
            ? () => (
              <TouchableOpacity
                onPress={() => setOptionsOpen(true)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={t.moreOptions}
              >
                <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
              </TouchableOpacity>
            )
            : undefined,
        }}
      />

      <FlatList
        data={[...comments].sort((a, b) => {
          const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
          if (pinDiff !== 0) return pinDiff;
          if (commentSort === "top") {
            return (
              (b.likeCount - a.likeCount) ||
              (new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
            );
          }
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        })}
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
              {/* Author strip */}
              <View style={[styles.authorHeader, { borderBottomColor: theme.border }]}>
                <TouchableOpacity
                  style={styles.authorLeft}
                  onPress={() =>
                    router.push(`/user/${encodeURIComponent(post.author.username)}`)
                  }
                >
                  {resolveMediaUrl(post.author.avatarUrl) ? (
                    <Image
                      source={{ uri: resolveMediaUrl(post.author.avatarUrl) }}
                      style={styles.authorAvatar}
                    />
                  ) : (
                    <View
                      style={[styles.authorAvatar, { backgroundColor: theme.secondaryBg }]}
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={styles.authorNameRow}>
                      <Text style={[styles.authorName, { color: theme.text }]}>
                        {post.author.username}
                      </Text>
                      {post.author.isVerified ? (
                        <Ionicons name="checkmark-circle" size={14} color="#0095F6" />
                      ) : null}
                      {relTime ? (
                        <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                          {" "}
                          · {relTime}
                        </Text>
                      ) : null}
                    </View>
                    {post.location ? (
                      <Text style={{ color: theme.secondaryText, fontSize: 12 }}>
                        {post.location}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              </View>

              {/* Media carousel with native Video + double-tap heart burst */}
              {mediaList.length > 0 ? (
                <View style={styles.mediaWrap}>
                  <ScrollView
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    onMomentumScrollEnd={(e) => {
                      if (W <= 0) return;
                      const idx = Math.round(e.nativeEvent.contentOffset.x / W);
                      setSlideIdx(idx);
                    }}
                  >
                    {mediaList.map((m, idx) => {
                      const isVideo = m.mediaType === "VIDEO";
                      const videoUri = resolveMediaUrl(m.mediaUrl);
                      const posterUri = resolveMediaUrl(m.thumbnailUrl || m.mediaUrl);
                      return (
                        <TouchableOpacity
                          key={m.id}
                          activeOpacity={1}
                          onPress={() => handleMediaPress(isVideo)}
                        >
                          <View style={{ width: W, height: W, backgroundColor: theme.secondaryBg }}>
                            {isVideo && videoUri ? (
                              <Video
                                source={{ uri: videoUri }}
                                posterSource={
                                  posterUri && posterUri !== videoUri
                                    ? { uri: posterUri }
                                    : undefined
                                }
                                usePoster={Boolean(posterUri && posterUri !== videoUri)}
                                style={{ width: W, height: W }}
                                resizeMode={ResizeMode.COVER}
                                isLooping
                                isMuted={muted}
                                shouldPlay={idx === slideIdx && !paused}
                              />
                            ) : posterUri ? (
                              <Image
                                source={{ uri: posterUri }}
                                style={{ width: W, height: W }}
                                resizeMode="cover"
                              />
                            ) : null}

                            {isVideo && paused && idx === slideIdx ? (
                              <View pointerEvents="none" style={styles.pausedOverlay}>
                                <View style={styles.pausedCircle}>
                                  <Ionicons
                                    name="play"
                                    size={32}
                                    color="#ffffff"
                                    style={{ marginLeft: 3 }}
                                  />
                                </View>
                              </View>
                            ) : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {isCurrentSlideVideo ? (
                    <TouchableOpacity
                      style={styles.mutePill}
                      onPress={() => setMuted((prev) => !prev)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons
                        name={muted ? "volume-mute" : "volume-high"}
                        size={15}
                        color="#ffffff"
                      />
                    </TouchableOpacity>
                  ) : null}

                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.heartOverlay,
                      { opacity: heartOpacity, transform: [{ scale: heartScale }] },
                    ]}
                  >
                    <Ionicons name="heart" size={92} color="#ffffff" />
                  </Animated.View>

                  {mediaList.length > 1 ? (
                    <View style={styles.dots}>
                      {mediaList.map((m, i) => (
                        <View
                          key={m.id}
                          style={[
                            styles.dot,
                            {
                              backgroundColor:
                                i === slideIdx ? theme.primary : "rgba(255,255,255,0.45)",
                            },
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.postActionsRow}>
                <View style={styles.postActionsLeft}>
                  <TouchableOpacity onPress={() => toggleLike(false)}>
                    <Ionicons
                      name={post.isLiked ? "heart" : "heart-outline"}
                      size={26}
                      color={post.isLiked ? theme.danger : theme.text}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => inputRef.current?.focus()}>
                    <Ionicons name="chatbubble-outline" size={24} color={theme.text} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={toggleRepost}
                    style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                  >
                    <Ionicons
                      name="repeat"
                      size={25}
                      color={post.isReposted ? "#00ba7c" : theme.text}
                    />
                    <Text
                      style={{
                        color: post.isReposted ? "#00ba7c" : theme.text,
                        fontSize: 13,
                        fontWeight: "600",
                      }}
                    >
                      {post.repostCount ?? 0}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setShareOpen(true)}>
                    <Ionicons name="paper-plane-outline" size={24} color={theme.text} />
                  </TouchableOpacity>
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
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                  <Text style={[styles.likesText, { color: theme.text }]}>
                    {post.likeCount} {t.likes}
                  </Text>
                  {comments.length > 1 && (
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      {(["top", "newest"] as const).map((k) => (
                        <TouchableOpacity
                          key={k}
                          onPress={() => setCommentSort(k)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 3,
                            borderRadius: 12,
                            backgroundColor:
                              commentSort === k ? theme.text : theme.secondaryBg,
                          }}
                        >
                          <Text
                            style={{
                              color: commentSort === k ? theme.bg : theme.secondaryText,
                              fontSize: 11,
                              fontWeight: "700",
                            }}
                          >
                            {k === "top"
                              ? locale.startsWith("zh")
                                ? "最热"
                                : "Top"
                              : locale.startsWith("zh")
                              ? "最新"
                              : "Newest"}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
                {editing ? (
                  <View style={{ gap: 8, marginTop: 8 }}>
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
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity
                        style={[styles.saveBtn, { flex: 1, backgroundColor: theme.secondaryBg }]}
                        onPress={() => setEditing(false)}
                      >
                        <Text style={{ color: theme.text, fontWeight: "600" }}>{t.cancel}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.saveBtn, { flex: 1, backgroundColor: theme.primaryButton }]}
                        onPress={saveEdit}
                      >
                        <Text style={{ color: "#ffffff", fontWeight: "600" }}>
                          {t.saveChanges}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : post.caption ? (
                  <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20, marginTop: 4 }}>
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
        style={{
          flexDirection: "row",
          justifyContent: "space-around",
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
          backgroundColor: theme.bg,
        }}
      >
        {QUICK_EMOJIS.map((em) => (
          <TouchableOpacity
            key={em}
            onPress={() => {
              setDraft((prev) => prev + em);
              inputRef.current?.focus();
            }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Text style={{ fontSize: 21 }}>{em}</Text>
          </TouchableOpacity>
        ))}
      </View>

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
          <Text
            style={[styles.sendText, { color: theme.primary, opacity: draft.trim() ? 1 : 0.4 }]}
          >
            {t.postAction}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Post Options Bottom Sheet */}
      <Modal
        visible={optionsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setOptionsOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setOptionsOpen(false)} />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>
            {isAuthor ? (
              <>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={() => {
                    setOptionsOpen(false);
                    setEditCaption(post?.caption || "");
                    setEditing(true);
                  }}
                >
                  <Ionicons name="create-outline" size={21} color={theme.text} />
                  <Text style={[styles.sheetOptionText, { color: theme.text }]}>
                    {t.editPost}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                  onPress={deletePost}
                >
                  <Ionicons name="trash-outline" size={21} color={theme.danger} />
                  <Text style={[styles.sheetOptionText, { color: theme.danger }]}>
                    {t.deleteAction}
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
              onPress={() => {
                setOptionsOpen(false);
                setShareOpen(true);
              }}
            >
              <Ionicons name="paper-plane-outline" size={21} color={theme.text} />
              <Text style={[styles.sheetOptionText, { color: theme.text }]}>{t.sharePost}</Text>
            </TouchableOpacity>

            {post ? (
              <TouchableOpacity
                style={[styles.sheetOptionRow, { borderBottomColor: theme.border }]}
                onPress={() => {
                  setOptionsOpen(false);
                  router.push(`/user/${encodeURIComponent(post.author.username)}`);
                }}
              >
                <Ionicons name="person-circle-outline" size={21} color={theme.text} />
                <Text style={[styles.sheetOptionText, { color: theme.text }]}>
                  {t.viewProfile}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetCancelBtn, { backgroundColor: theme.secondaryBg }]}
              onPress={() => setOptionsOpen(false)}
            >
              <Text style={[styles.sheetCancelText, { color: theme.text }]}>{t.cancel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <SharePostSheet
        visible={shareOpen}
        postId={post?.id ?? null}
        postAuthorUsername={post?.author.username}
        onClose={() => setShareOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  authorHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 0.5,
  },
  authorLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  authorAvatar: { width: 34, height: 34, borderRadius: 17 },
  authorNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  authorName: { fontWeight: "700", fontSize: 14 },
  mediaWrap: { position: "relative" },
  pausedOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  pausedCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  mutePill: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.62)",
    justifyContent: "center",
    alignItems: "center",
  },
  heartOverlay: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  dots: {
    position: "absolute",
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  postActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  postActionsLeft: { flexDirection: "row", alignItems: "center", gap: 16 },
  captionBox: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 0.5 },
  likesText: { fontWeight: "700", fontSize: 14 },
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
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  bottomSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
  },
  sheetHandleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  sheetOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 0.5,
  },
  sheetOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
  },
  sheetCancelBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
