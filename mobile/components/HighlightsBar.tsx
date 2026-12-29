import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  Alert,
  StyleSheet,
  Dimensions,
  SafeAreaView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

const HL_COPY: Record<
  MobileLocale,
  {
    newBtn: string;
    newTitle: string;
    cancel: string;
    done: string;
    del: string;
    namePlaceholder: string;
    selectItems: (n: number) => string;
    errTitle: string;
    tryAgain: string;
    deleteTitle: string;
    deleteDesc: string;
  }
> = {
  "zh-CN": {
    newBtn: "新建",
    newTitle: "新建精选",
    cancel: "取消",
    done: "完成",
    del: "删除",
    namePlaceholder: "输入精选名称（如：日常、旅行）",
    selectItems: (n) => `选择精选内容（已选 ${n}/20）`,
    errTitle: "创建失败",
    tryAgain: "请重试",
    deleteTitle: "确定删除这条精选吗？",
    deleteDesc: "删除后将从个人主页移除，原帖子不受影响。",
  },
  "zh-TW": {
    newBtn: "新增",
    newTitle: "新增精選動態",
    cancel: "取消",
    done: "完成",
    del: "刪除",
    namePlaceholder: "輸入精選名稱（例如：日常、旅行）",
    selectItems: (n) => `選擇精選內容（已選 ${n}/20）`,
    errTitle: "建立失敗",
    tryAgain: "請重試",
    deleteTitle: "確定刪除此精選動態嗎？",
    deleteDesc: "刪除後將從個人檔案移除，原貼文不受影響。",
  },
  en: {
    newBtn: "New",
    newTitle: "New Highlight",
    cancel: "Cancel",
    done: "Done",
    del: "Delete",
    namePlaceholder: "Highlight name (e.g. Travel)",
    selectItems: (n) => `Select items (${n}/20)`,
    errTitle: "Error",
    tryAgain: "Please try again",
    deleteTitle: "Delete highlight?",
    deleteDesc: "This highlight will be removed from your profile.",
  },
  ja: {
    newBtn: "新規",
    newTitle: "新規ハイライト",
    cancel: "キャンセル",
    done: "完了",
    del: "削除",
    namePlaceholder: "ハイライト名（例：旅行）",
    selectItems: (n) => `アイテムを選択（${n}/20）`,
    errTitle: "エラー",
    tryAgain: "もう一度お試しください",
    deleteTitle: "ハイライトを削除しますか？",
    deleteDesc: "プロフィールから削除されますが、元の投稿は残ります。",
  },
  ko: {
    newBtn: "새로 만들기",
    newTitle: "새 하이라이트",
    cancel: "취소",
    done: "완료",
    del: "삭제",
    namePlaceholder: "하이라이트 이름 (예: 여행)",
    selectItems: (n) => `항목 선택 (${n}/20)`,
    errTitle: "오류",
    tryAgain: "다시 시도하세요",
    deleteTitle: "하이라이트를 삭제할까요?",
    deleteDesc: "프로필에서 제거되며 원본 게시물은 유지됩니다.",
  },
};

export interface MobileHighlightItem {
  id: string;
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  caption: string | null;
  orderIndex: number;
}

export interface MobileHighlight {
  id: string;
  userId: string;
  title: string;
  coverUrl: string;
  items: MobileHighlightItem[];
}

interface CandidatePost {
  id: string;
  caption?: string | null;
  media?: Array<{ id?: string; mediaUrl: string; thumbnailUrl?: string | null; mediaType?: string }>;
}

const { width: SCREEN_W } = Dimensions.get("window");

export function HighlightsBar({
  username,
  isOwner,
  posts = [],
}: {
  username?: string | null;
  isOwner: boolean;
  posts?: CandidatePost[];
}) {
  const { theme, locale } = useTheme();
  const l = HL_COPY[locale] || HL_COPY["zh-CN"];
  const [highlights, setHighlights] = useState<MobileHighlight[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Array<{ mediaUrl: string; mediaType: "IMAGE" | "VIDEO"; caption?: string | null }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [active, setActive] = useState<MobileHighlight | null>(null);
  const [viewerIdx, setViewerIdx] = useState(0);

  const loadHighlights = useCallback(async () => {
    if (!username) return;
    const { ok, data } = await apiFetch<{ highlights?: MobileHighlight[] }>(
      `/api/users/${encodeURIComponent(username)}/highlights`
    );
    if (ok && Array.isArray(data.highlights)) {
      setHighlights(data.highlights);
    }
  }, [username]);

  useEffect(() => {
    loadHighlights();
  }, [loadHighlights]);

  if (!isOwner && highlights.length === 0) return null;

  const candidates = posts.flatMap((p) =>
    (p.media || []).map((m, idx) => ({
      key: m.id || `${p.id}-${idx}`,
      mediaUrl: m.mediaUrl,
      thumb: resolveMediaUrl(m.thumbnailUrl || m.mediaUrl),
      mediaType: (m.mediaType === "VIDEO" ? "VIDEO" : "IMAGE") as "IMAGE" | "VIDEO",
      caption: p.caption || null,
    }))
  );

  const toggleSelect = (item: { mediaUrl: string; mediaType: "IMAGE" | "VIDEO"; caption?: string | null }) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.mediaUrl === item.mediaUrl);
      if (exists) return prev.filter((s) => s.mediaUrl !== item.mediaUrl);
      if (prev.length >= 20) return prev;
      return [...prev, item];
    });
  };

  const handleCreate = async () => {
    const trimmed = title.trim();
    if (!trimmed || selected.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const { ok, data } = await apiFetch<{ highlight?: MobileHighlight; error?: string }>(
        "/api/highlights",
        {
          method: "POST",
          body: JSON.stringify({
            title: trimmed,
            coverUrl: selected[0].mediaUrl,
            items: selected,
          }),
        }
      );
      if (ok && data.highlight) {
        setHighlights((prev) => [data.highlight!, ...prev]);
        setCreateOpen(false);
        setTitle("");
        setSelected([]);
      } else {
        Alert.alert(l.errTitle, data.error || l.tryAgain);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteHighlight = (hl: MobileHighlight) => {
    Alert.alert(l.deleteTitle, l.deleteDesc, [
      { text: l.cancel, style: "cancel" },
      {
        text: l.del,
        style: "destructive",
        onPress: async () => {
          const { ok } = await apiFetch(`/api/highlights/${hl.id}`, { method: "DELETE" });
          if (ok) {
            setHighlights((prev) => prev.filter((x) => x.id !== hl.id));
            setActive(null);
          }
        },
      },
    ]);
  };

  const currentSlide = active?.items[Math.min(viewerIdx, Math.max(0, (active?.items.length || 1) - 1))];

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {highlights.map((hl) => {
          const uri = resolveMediaUrl(hl.coverUrl);
          return (
            <TouchableOpacity
              key={hl.id}
              style={styles.circleItem}
              activeOpacity={0.75}
              onPress={() => {
                setViewerIdx(0);
                setActive(hl);
              }}
            >
              <View style={[styles.ring, { borderColor: theme.border }]}>
                {uri ? (
                  <Image source={{ uri }} style={styles.coverImg} />
                ) : (
                  <View style={[styles.coverImg, { backgroundColor: theme.secondaryBg }]} />
                )}
              </View>
              <Text style={[styles.label, { color: theme.text }]} numberOfLines={1}>
                {hl.title}
              </Text>
            </TouchableOpacity>
          );
        })}

        {isOwner && (
          <TouchableOpacity
            style={styles.circleItem}
            activeOpacity={0.75}
            onPress={() => {
              setTitle("");
              setSelected([]);
              setCreateOpen(true);
            }}
          >
            <View style={[styles.ring, { borderColor: theme.border }]}>
              <View style={[styles.newInner, { backgroundColor: theme.secondaryBg }]}>
                <Ionicons name="add" size={28} color={theme.text} />
              </View>
            </View>
            <Text style={[styles.label, { color: theme.text }]} numberOfLines={1}>
              {l.newBtn}
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Create Highlight Modal */}
      <Modal
        visible={createOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCreateOpen(false)}
      >
        <SafeAreaView style={[styles.modalRoot, { backgroundColor: theme.bg }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setCreateOpen(false)}>
              <Text style={{ color: theme.secondaryText, fontSize: 15 }}>
                {l.cancel}
              </Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {l.newTitle}
            </Text>
            <TouchableOpacity
              onPress={handleCreate}
              disabled={submitting || !title.trim() || selected.length === 0}
            >
              <Text
                style={{
                  color: theme.primary,
                  fontSize: 15,
                  fontWeight: "600",
                  opacity: submitting || !title.trim() || selected.length === 0 ? 0.4 : 1,
                }}
              >
                {l.done}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.inputRow}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={40}
              placeholder={l.namePlaceholder}
              placeholderTextColor={theme.secondaryText}
              style={[
                styles.titleInput,
                { color: theme.text, borderColor: theme.border, backgroundColor: theme.secondaryBg },
              ]}
            />
          </View>

          <Text style={[styles.selectHint, { color: theme.secondaryText }]}>
            {l.selectItems(selected.length)}
          </Text>

          <ScrollView contentContainerStyle={styles.grid}>
            {candidates.map((c) => {
              const idx = selected.findIndex((s) => s.mediaUrl === c.mediaUrl);
              const isSel = idx !== -1;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={styles.gridCell}
                  activeOpacity={0.8}
                  onPress={() => toggleSelect(c)}
                >
                  {c.thumb ? (
                    <Image source={{ uri: c.thumb }} style={styles.gridImg} />
                  ) : (
                    <View style={[styles.gridImg, { backgroundColor: theme.secondaryBg }]} />
                  )}
                  <View
                    style={[
                      styles.badge,
                      isSel
                        ? { backgroundColor: "#0064E0", borderColor: "#0064E0" }
                        : { backgroundColor: "rgba(0,0,0,0.35)", borderColor: "#fff" },
                    ]}
                  >
                    {isSel && <Text style={styles.badgeText}>{idx + 1}</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Fullscreen Highlight Viewer Modal */}
      <Modal
        visible={Boolean(active)}
        animationType="fade"
        onRequestClose={() => setActive(null)}
      >
        <SafeAreaView style={styles.viewerRoot}>
          {active && currentSlide && (
            <>
              <View style={styles.progressRow}>
                {active.items.map((it, i) => (
                  <View key={it.id} style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: i <= viewerIdx ? "100%" : "0%" },
                      ]}
                    />
                  </View>
                ))}
              </View>

              <View style={styles.viewerTopBar}>
                <View style={styles.viewerTitleRow}>
                  {resolveMediaUrl(active.coverUrl) ? (
                    <Image
                      source={{ uri: resolveMediaUrl(active.coverUrl)! }}
                      style={styles.viewerAvatar}
                    />
                  ) : null}
                  <Text style={styles.viewerTitle} numberOfLines={1}>
                    {active.title}
                  </Text>
                </View>
                <View style={styles.viewerActions}>
                  {isOwner && (
                    <TouchableOpacity
                      onPress={() => confirmDeleteHighlight(active)}
                      style={styles.viewerDeleteBtn}
                    >
                      <Text style={styles.viewerDeleteText}>{l.del}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => setActive(null)} style={styles.viewerCloseBtn}>
                    <Ionicons name="close" size={24} color="#fff" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.viewerStage}>
                {resolveMediaUrl(currentSlide.mediaUrl) ? (
                  <Image
                    source={{ uri: resolveMediaUrl(currentSlide.mediaUrl)! }}
                    style={styles.viewerMedia}
                    resizeMode="contain"
                  />
                ) : null}
                <View style={styles.tapZones}>
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() => setViewerIdx((i) => (i > 0 ? i - 1 : 0))}
                  />
                  <TouchableOpacity
                    style={{ flex: 2 }}
                    onPress={() => {
                      if (viewerIdx + 1 < active.items.length) {
                        setViewerIdx((i) => i + 1);
                      } else {
                        setActive(null);
                      }
                    }}
                  />
                </View>
              </View>

              {currentSlide.caption ? (
                <View style={styles.viewerCaptionBox}>
                  <Text style={styles.viewerCaption}>{currentSlide.caption}</Text>
                </View>
              ) : null}
            </>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 14, marginBottom: 4 },
  scrollContent: { paddingHorizontal: 2, gap: 14 },
  circleItem: { alignItems: "center", width: 66 },
  ring: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1,
    padding: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: { width: "100%", height: "100%", borderRadius: 28 },
  newInner: {
    width: "100%",
    height: "100%",
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 12, marginTop: 5, textAlign: "center", width: 66 },
  modalRoot: { flex: 1 },
  modalHeader: {
    height: 50,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 16, fontWeight: "700" },
  inputRow: { paddingHorizontal: 16, paddingTop: 14 },
  titleInput: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  selectHint: { paddingHorizontal: 16, paddingVertical: 10, fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 12, gap: 4 },
  gridCell: {
    width: (SCREEN_W - 32) / 3,
    height: (SCREEN_W - 32) / 3,
    borderRadius: 6,
    overflow: "hidden",
    position: "relative",
  },
  gridImg: { width: "100%", height: "100%" },
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  viewerRoot: { flex: 1, backgroundColor: "#000" },
  progressRow: { flexDirection: "row", gap: 4, paddingHorizontal: 12, paddingTop: 8 },
  progressTrack: { flex: 1, height: 2.5, backgroundColor: "rgba(255,255,255,0.3)", borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: "#fff" },
  viewerTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  viewerTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  viewerAvatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)" },
  viewerTitle: { color: "#fff", fontSize: 15, fontWeight: "600", flex: 1 },
  viewerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  viewerDeleteBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.5)" },
  viewerDeleteText: { color: "#ff5c5c", fontSize: 13, fontWeight: "600" },
  viewerCloseBtn: { padding: 4 },
  viewerStage: { flex: 1, position: "relative", justifyContent: "center", alignItems: "center" },
  viewerMedia: { width: "100%", height: "100%" },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: "row" },
  viewerCaptionBox: {
    position: "absolute",
    bottom: 28,
    left: 16,
    right: 16,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 12,
    padding: 12,
  },
  viewerCaption: { color: "#fff", fontSize: 14, textAlign: "center" },
});
