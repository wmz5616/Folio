import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Animated,
  RefreshControl,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect } from "react-native-svg";
import QRCode from "qrcode";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { API_BASE_URL, apiFetch, resolveMediaUrl } from "@/lib/api";
import { HighlightsBar } from "@/components/HighlightsBar";
import { uploadMediaNative } from "@/lib/upload";
import type { MobileLocale } from "@/lib/i18n";

interface ProfileData {
  id: string;
  username: string;
  fullName: string;
  bio: string | null;
  website?: string | null;
  avatarUrl: string;
  isVerified?: boolean;
  isPrivate?: boolean;
  postCount: number;
  followerCount: number;
  followingCount: number;
}

interface GridPost {
  id: string;
  type?: "POST" | "REEL";
  isPinned?: boolean;
  media?: Array<{
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType?: "IMAGE" | "VIDEO";
  }>;
}

interface NoteData {
  text: string;
  audience: "mutual_followers" | "close_friends";
  createdAt: string;
  expiresAt: string;
}

interface ConnectionUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified?: boolean;
  isFollowing?: boolean;
  isRequested?: boolean;
}

type LocalStrings = {
  notePlaceholder: string;
  newNote: string;
  editNote: string;
  noteInputHint: string;
  shareNote: string;
  deleteNote: string;
  noteAudienceFollowers: string;
  noteAudienceCloseFriends: string;
  noteSaved: string;
  noteDeleted: string;
  noReels: string;
  noSaved: string;
  noTagged: string;
  shareProfile: string;
  changeColor: string;
  noConnections: string;
  searchUsers: string;
  websitePlaceholder: string;
  saving: string;
  uploadingPhoto: string;
  noteHint24h: string;
};

const LOCAL_I18N: Record<MobileLocale, LocalStrings> = {
  "zh-CN": {
    notePlaceholder: "分享想法...",
    newNote: "新便利贴",
    editNote: "编辑便利贴",
    noteInputHint: "分享此刻的想法...",
    shareNote: "分享",
    deleteNote: "删除便利贴",
    noteAudienceFollowers: "互相关注的粉丝",
    noteAudienceCloseFriends: "挚友",
    noteSaved: "便利贴已发布",
    noteDeleted: "便利贴已删除",
    noReels: "暂无 Reels",
    noSaved: "暂无收藏帖子",
    noTagged: "暂无标记你的照片",
    shareProfile: "分享主页",
    changeColor: "切换配色",
    noConnections: "暂无用户",
    searchUsers: "搜索用户...",
    websitePlaceholder: "https://example.com",
    saving: "保存中...",
    uploadingPhoto: "上传头像中...",
    noteHint24h: "24 小时内可见",
  },
  "zh-TW": {
    notePlaceholder: "分享想法...",
    newNote: "新增便利貼",
    editNote: "編輯便利貼",
    noteInputHint: "分享此刻的想法...",
    shareNote: "分享",
    deleteNote: "刪除便利貼",
    noteAudienceFollowers: "互相追蹤的粉絲",
    noteAudienceCloseFriends: "摯友",
    noteSaved: "便利貼已發佈",
    noteDeleted: "便利貼已刪除",
    noReels: "尚無 Reels",
    noSaved: "尚無珍藏貼文",
    noTagged: "尚無標註你的相片",
    shareProfile: "分享個人檔案",
    changeColor: "切換配色",
    noConnections: "尚無用戶",
    searchUsers: "搜尋用戶...",
    websitePlaceholder: "https://example.com",
    saving: "儲存中...",
    uploadingPhoto: "上傳頭像中...",
    noteHint24h: "24 小時內可見",
  },
  en: {
    notePlaceholder: "Note...",
    newNote: "New note",
    editNote: "Your note",
    noteInputHint: "Share a thought...",
    shareNote: "Share",
    deleteNote: "Delete note",
    noteAudienceFollowers: "Followers you follow back",
    noteAudienceCloseFriends: "Close Friends",
    noteSaved: "Note shared",
    noteDeleted: "Note deleted",
    noReels: "No Reels yet",
    noSaved: "No saved posts yet",
    noTagged: "No photos of you yet",
    shareProfile: "Share profile",
    changeColor: "Color",
    noConnections: "No users found",
    searchUsers: "Search...",
    websitePlaceholder: "https://example.com",
    saving: "Saving...",
    uploadingPhoto: "Uploading...",
    noteHint24h: "Visible for 24 hours",
  },
  ja: {
    notePlaceholder: "ノート...",
    newNote: "新しいノート",
    editNote: "ノートを編集",
    noteInputHint: "今の気持ちをシェア...",
    shareNote: "シェア",
    deleteNote: "ノートを削除",
    noteAudienceFollowers: "相互フォローのフォロワー",
    noteAudienceCloseFriends: "親しい友達",
    noteSaved: "ノートをシェアしました",
    noteDeleted: "ノートを削除しました",
    noReels: "リールはまだありません",
    noSaved: "保存済みの投稿はありません",
    noTagged: "タグ付けされた写真はありません",
    shareProfile: "プロフィールをシェア",
    changeColor: "カラー",
    noConnections: "ユーザーがいません",
    searchUsers: "検索...",
    websitePlaceholder: "https://example.com",
    saving: "保存中...",
    uploadingPhoto: "アップロード中...",
    noteHint24h: "24時間表示されます",
  },
  ko: {
    notePlaceholder: "메모...",
    newNote: "새 메모",
    editNote: "메모 수정",
    noteInputHint: "생각을 공유해 보세요...",
    shareNote: "공유",
    deleteNote: "메모 삭제",
    noteAudienceFollowers: "맞팔로우 중인 팔로워",
    noteAudienceCloseFriends: "친한 친구",
    noteSaved: "메모가 공유되었습니다",
    noteDeleted: "메모가 삭제되었습니다",
    noReels: "릴스가 없습니다",
    noSaved: "저장된 게시물이 없습니다",
    noTagged: "태그된 사진이 없습니다",
    shareProfile: "프로필 공유",
    changeColor: "색상",
    noConnections: "사용자가 없습니다",
    searchUsers: "검색...",
    websitePlaceholder: "https://example.com",
    saving: "저장 중...",
    uploadingPhoto: "업로드 중...",
    noteHint24h: "24시간 동안 표시됩니다",
  },
};

const SKELETON_ROWS = [0, 1, 2, 3];

function ProfileGridSkeleton() {
  const { theme } = useTheme();
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ opacity: pulse }}>
      {SKELETON_ROWS.map((row) => (
        <View key={row} style={styles.skeletonRow}>
          {[0, 1, 2].map((col) => (
            <View
              key={col}
              style={[
                styles.skeletonTile,
                { backgroundColor: theme.secondaryBg, borderColor: theme.bg },
              ]}
            />
          ))}
        </View>
      ))}
    </Animated.View>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();
  const { theme, locale, t } = useTheme();
  const loc = LOCAL_I18N[locale] || LOCAL_I18N["zh-CN"];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [posts, setPosts] = useState<GridPost[]>([]);
  const [reels, setReels] = useState<GridPost[]>([]);
  const [saved, setSaved] = useState<GridPost[]>([]);
  const [tagged, setTagged] = useState<GridPost[]>([]);
  const [myNote, setMyNote] = useState<NoteData | null>(null);
  const [activeTab, setActiveTab] = useState<"posts" | "reels" | "saved" | "tagged">("posts");
  const [shareQrVisible, setShareQrVisible] = useState(false);
  const [qrColorIdx, setQrColorIdx] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Note composer modal state
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteAudience, setNoteAudience] = useState<"mutual_followers" | "close_friends">(
    "mutual_followers"
  );
  const [noteSaving, setNoteSaving] = useState(false);

  // Connections modal state
  const [connModalVisible, setConnModalVisible] = useState(false);
  const [connType, setConnType] = useState<"followers" | "following">("followers");
  const [connUsers, setConnUsers] = useState<ConnectionUser[]>([]);
  const [connLoading, setConnLoading] = useState(false);
  const [connQuery, setConnQuery] = useState("");

  // Edit profile modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editFullName, setEditFullName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [editUploading, setEditUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  const loadProfile = useCallback(
    async (isRefresh = false) => {
      if (!user?.username) return;
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const [profileRes, notesRes] = await Promise.all([
          apiFetch<{
            profile?: ProfileData;
            posts?: GridPost[];
            reels?: GridPost[];
            saved?: GridPost[];
            tagged?: GridPost[];
          }>(`/api/users/${encodeURIComponent(user.username)}`),
          apiFetch<{ myNote?: NoteData | null }>("/api/notes"),
        ]);
        if (profileRes.ok) {
          if (profileRes.data.profile) setProfile(profileRes.data.profile);
          if (Array.isArray(profileRes.data.posts)) setPosts(profileRes.data.posts);
          if (Array.isArray(profileRes.data.reels)) setReels(profileRes.data.reels);
          if (Array.isArray(profileRes.data.saved)) setSaved(profileRes.data.saved);
          if (Array.isArray(profileRes.data.tagged)) setTagged(profileRes.data.tagged);
        }
        if (notesRes.ok) {
          setMyNote(notesRes.data.myNote ?? null);
        }
      } finally {
        setInitialLoading(false);
        setRefreshing(false);
      }
    },
    [user?.username]
  );

  useEffect(() => {
    loadProfile(false);
  }, [loadProfile]);

  const openNoteModal = () => {
    setNoteText(myNote?.text || "");
    setNoteAudience(myNote?.audience || "mutual_followers");
    setNoteModalVisible(true);
  };

  const handleSaveNote = async () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setNoteSaving(true);
    try {
      const { ok, data } = await apiFetch<{ note?: NoteData; error?: string }>("/api/notes", {
        method: "POST",
        body: JSON.stringify({ text: trimmed, audience: noteAudience }),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      if (data.note) setMyNote(data.note);
      setNoteModalVisible(false);
    } finally {
      setNoteSaving(false);
    }
  };

  const handleDeleteNote = async () => {
    setNoteSaving(true);
    try {
      const { ok, data } = await apiFetch<{ ok?: boolean; error?: string }>("/api/notes", {
        method: "DELETE",
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      setMyNote(null);
      setNoteModalVisible(false);
    } finally {
      setNoteSaving(false);
    }
  };

  const fetchConnections = useCallback(
    async (type: "followers" | "following") => {
      const uname = profile?.username || user?.username;
      if (!uname) return;
      setConnLoading(true);
      try {
        const { ok, data } = await apiFetch<{ users?: ConnectionUser[] }>(
          `/api/users/${encodeURIComponent(uname)}/connections?type=${type}`
        );
        if (ok && Array.isArray(data.users)) {
          setConnUsers(data.users);
        } else {
          setConnUsers([]);
        }
      } finally {
        setConnLoading(false);
      }
    },
    [profile?.username, user?.username]
  );

  const openConnectionsModal = (type: "followers" | "following") => {
    setConnType(type);
    setConnQuery("");
    setConnModalVisible(true);
    fetchConnections(type);
  };

  const switchConnType = (type: "followers" | "following") => {
    if (type === connType) return;
    setConnType(type);
    fetchConnections(type);
  };

  const openEditProfileModal = () => {
    setEditFullName(profile?.fullName || user?.fullName || "");
    setEditBio(profile?.bio ?? user?.bio ?? "");
    setEditWebsite(profile?.website || "");
    setEditAvatarUrl(profile?.avatarUrl || user?.avatarUrl || "");
    setEditModalVisible(true);
  };

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.permissionTitle, t.libraryPermissionRequired);
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;
    setEditUploading(true);
    try {
      const asset = res.assets[0];
      const uploaded = await uploadMediaNative(asset.uri, asset.mimeType || "image/jpeg");
      setEditAvatarUrl(uploaded.url);
    } catch {
      Alert.alert(t.errorTitle, t.uploadFailed);
    } finally {
      setEditUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    const trimmedName = editFullName.trim();
    if (!trimmedName) {
      Alert.alert(t.errorTitle, t.fillAllFields);
      return;
    }
    setEditSaving(true);
    try {
      const payload: Record<string, string> = {
        fullName: trimmedName,
        bio: editBio,
        website: editWebsite.trim(),
      };
      if (editAvatarUrl && editAvatarUrl !== (profile?.avatarUrl || user?.avatarUrl)) {
        payload.avatarUrl = editAvatarUrl;
      }
      const { ok, data } = await apiFetch<{ error?: string }>("/api/users/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      await Promise.all([refreshMe(), loadProfile(false)]);
      setEditModalVisible(false);
      Alert.alert(t.successTitle, t.profileUpdated);
    } finally {
      setEditSaving(false);
    }
  };

  const openWebsite = (url: string) => {
    const target = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    Linking.openURL(target).catch(() => {});
  };

  const avatarUri = resolveMediaUrl(profile?.avatarUrl || user?.avatarUrl);
  const editAvatarPreviewUri = resolveMediaUrl(editAvatarUrl);
  const activeList =
    activeTab === "posts"
      ? posts
      : activeTab === "reels"
      ? reels
      : activeTab === "saved"
      ? saved
      : tagged;
  const isVerified = Boolean(profile?.isVerified ?? user?.isVerified);

  const filteredConnUsers = connQuery.trim()
    ? connUsers.filter((u) => {
        const q = connQuery.trim().toLowerCase();
        return (
          u.username.toLowerCase().includes(q) ||
          (u.fullName || "").toLowerCase().includes(q)
        );
      })
    : connUsers;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <FlatList
        style={[styles.container, { backgroundColor: theme.bg }]}
        contentContainerStyle={{ paddingBottom: Math.max(108, insets.bottom + 92) }}
        data={activeList}
        numColumns={3}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadProfile(true)}
            tintColor={theme.text}
            colors={[theme.text]}
            progressBackgroundColor={theme.elevated}
          />
        }
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <View>
            {/* Official Profile Top Bar: username left | + and hamburger right */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 16,
                paddingTop: Math.max(8, insets.top + 4),
                paddingBottom: 6,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }}>
                <Text
                  style={{ color: theme.text, fontSize: 20, fontWeight: "700" }}
                  numberOfLines={1}
                >
                  {profile?.username || user?.username}
                </Text>
                {isVerified && (
                  <Ionicons name="checkmark-circle" size={16} color="#0095F6" />
                )}
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                <TouchableOpacity onPress={() => router.push("/(tabs)/create")}>
                  <Ionicons name="add-circle-outline" size={26} color={theme.text} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => router.push("/settings")}>
                  <Ionicons name="menu-outline" size={27} color={theme.text} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.header}>
              <View style={styles.topRow}>
                <View style={styles.avatarColumn}>
                  {/* Floating 24h Note bubble */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={openNoteModal}
                    style={[
                      styles.noteBubble,
                      {
                        backgroundColor: theme.elevated,
                        borderColor: theme.border,
                        shadowColor: "#000",
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.noteBubbleText,
                        { color: myNote ? theme.text : theme.secondaryText },
                      ]}
                    >
                      {myNote ? myNote.text : loc.notePlaceholder}
                    </Text>
                    {myNote?.audience === "close_friends" && (
                      <View style={styles.noteCloseFriendDot} />
                    )}
                  </TouchableOpacity>
                  <View style={styles.noteTailWrap} pointerEvents="none">
                    <View
                      style={[
                        styles.noteTailLarge,
                        { backgroundColor: theme.elevated, borderColor: theme.border },
                      ]}
                    />
                    <View
                      style={[
                        styles.noteTailSmall,
                        { backgroundColor: theme.elevated, borderColor: theme.border },
                      ]}
                    />
                  </View>

                  <TouchableOpacity activeOpacity={0.85} onPress={openEditProfileModal}>
                    {avatarUri ? (
                      <Image source={{ uri: avatarUri }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.stats}>
                  <View style={styles.statItem}>
                    <Text style={[styles.statNum, { color: theme.text }]}>
                      {profile?.postCount ?? 0}
                    </Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                      {t.posts}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.statItem}
                    activeOpacity={0.7}
                    onPress={() => openConnectionsModal("followers")}
                  >
                    <Text style={[styles.statNum, { color: theme.text }]}>
                      {profile?.followerCount ?? 0}
                    </Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                      {t.followers}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.statItem}
                    activeOpacity={0.7}
                    onPress={() => openConnectionsModal("following")}
                  >
                    <Text style={[styles.statNum, { color: theme.text }]}>
                      {profile?.followingCount ?? 0}
                    </Text>
                    <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                      {t.followingCount}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.nameRow}>
                <Text style={[styles.fullName, { color: theme.text }]}>
                  {profile?.fullName || user?.fullName}
                </Text>
                {isVerified && (
                  <Ionicons name="checkmark-circle" size={16} color="#0095F6" />
                )}
              </View>

              {profile?.bio ? (
                <Text style={[styles.bio, { color: theme.text }]}>{profile.bio}</Text>
              ) : null}

              {profile?.website ? (
                <TouchableOpacity
                  style={styles.websiteRow}
                  onPress={() => openWebsite(profile.website!)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="link-outline" size={14} color={theme.primary} />
                  <Text style={[styles.websiteText, { color: theme.primary }]} numberOfLines={1}>
                    {profile.website.replace(/^https?:\/\//i, "")}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.secondaryBg }]}
                  onPress={openEditProfileModal}
                >
                  <Text style={[styles.actionBtnText, { color: theme.text }]}>
                    {t.editProfile}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.secondaryBg }]}
                  onPress={() => setShareQrVisible(true)}
                >
                  <Text style={[styles.actionBtnText, { color: theme.text }]}>
                    {loc.shareProfile}
                  </Text>
                </TouchableOpacity>
              </View>

              <HighlightsBar
                username={profile?.username || user?.username}
                isOwner
                posts={posts}
              />
            </View>

            {/* 3 Instagram Grid Tabs: Posts | Reels | Saved */}
            <View style={[styles.tabRow, { borderColor: theme.border }]}>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  activeTab === "posts" && { borderBottomWidth: 2, borderBottomColor: theme.text },
                ]}
                onPress={() => setActiveTab("posts")}
              >
                <Ionicons
                  name={activeTab === "posts" ? "grid" : "grid-outline"}
                  size={22}
                  color={activeTab === "posts" ? theme.text : theme.secondaryText}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  activeTab === "reels" && { borderBottomWidth: 2, borderBottomColor: theme.text },
                ]}
                onPress={() => setActiveTab("reels")}
              >
                <Ionicons
                  name={activeTab === "reels" ? "film" : "film-outline"}
                  size={22}
                  color={activeTab === "reels" ? theme.text : theme.secondaryText}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  activeTab === "saved" && { borderBottomWidth: 2, borderBottomColor: theme.text },
                ]}
                onPress={() => setActiveTab("saved")}
              >
                <Ionicons
                  name={activeTab === "saved" ? "bookmark" : "bookmark-outline"}
                  size={22}
                  color={activeTab === "saved" ? theme.text : theme.secondaryText}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  activeTab === "tagged" && { borderBottomWidth: 2, borderBottomColor: theme.text },
                ]}
                onPress={() => setActiveTab("tagged")}
              >
                <Ionicons
                  name={activeTab === "tagged" ? "person" : "person-outline"}
                  size={22}
                  color={activeTab === "tagged" ? theme.text : theme.secondaryText}
                />
              </TouchableOpacity>
            </View>
          </View>
        }
        ListEmptyComponent={
          initialLoading ? (
            <ProfileGridSkeleton />
          ) : (
            <View style={styles.empty}>
              <Ionicons
                name={
                  activeTab === "reels"
                    ? "film-outline"
                    : activeTab === "saved"
                    ? "bookmark-outline"
                    : "camera-outline"
                }
                size={36}
                color={theme.secondaryText}
              />
              <Text style={{ color: theme.secondaryText, marginTop: 10 }}>
                {activeTab === "reels"
                  ? loc.noReels
                  : activeTab === "saved"
                  ? loc.noSaved
                  : activeTab === "tagged"
                  ? loc.noTagged
                  : t.noPosts}
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const firstMedia = item.media?.[0];
          const uri = resolveMediaUrl(firstMedia?.thumbnailUrl || firstMedia?.mediaUrl);
          const isReel = item.type === "REEL" || firstMedia?.mediaType === "VIDEO";
          const isCarousel = !isReel && (item.media?.length ?? 0) > 1;

          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push(`/post/${item.id}`)}
              style={{ width: tileSize, height: tileSize }}
            >
              {uri ? (
                <Image
                  source={{ uri }}
                  style={{
                    width: tileSize,
                    height: tileSize,
                    borderWidth: 0.5,
                    borderColor: theme.bg,
                  }}
                />
              ) : (
                <View
                  style={{
                    width: tileSize,
                    height: tileSize,
                    borderWidth: 0.5,
                    backgroundColor: theme.secondaryBg,
                    borderColor: theme.bg,
                  }}
                />
              )}
              {(item.isPinned && activeTab === "posts") || isReel || isCarousel ? (
                <View style={[styles.tileBadge, { flexDirection: "row", gap: 4 }]} pointerEvents="none">
                  {item.isPinned && activeTab === "posts" && (
                    <Ionicons
                      name="pin"
                      size={15}
                      color="#ffffff"
                      style={styles.tileBadgeIcon}
                    />
                  )}
                  {(isReel || isCarousel) && (
                    <Ionicons
                      name={isReel ? "film" : "copy"}
                      size={16}
                      color="#ffffff"
                      style={styles.tileBadgeIcon}
                    />
                  )}
                </View>
              ) : null}
            </TouchableOpacity>
          );
        }}
      />

      {/* Share Profile QR Modal */}
      <Modal
        visible={shareQrVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setShareQrVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.72)",
            justifyContent: "center",
            alignItems: "center",
            padding: 24,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 340,
              borderRadius: 22,
              padding: 20,
              backgroundColor: ["#dd2a7b", "#3b82f6", "#10b981", "#8b5cf6", "#1f2937"][
                qrColorIdx % 5
              ],
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <TouchableOpacity
                onPress={() => setQrColorIdx((i) => (i + 1) % 5)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 16,
                  backgroundColor: "rgba(255,255,255,0.22)",
                }}
              >
                <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>
                  {loc.changeColor}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setShareQrVisible(false)}>
                <Ionicons name="close" size={24} color="#ffffff" />
              </TouchableOpacity>
            </View>

            <View
              style={{
                backgroundColor: "#ffffff",
                borderRadius: 18,
                padding: 20,
                alignItems: "center",
              }}
            >
              {(() => {
                const uname = profile?.username || user?.username || "";
                const qrUrl = `${API_BASE_URL.replace(/\/$/, "")}/${encodeURIComponent(uname)}`;
                const qr = QRCode.create(qrUrl, { errorCorrectionLevel: "M" });
                const n = qr.modules.size;
                const data = qr.modules.data;
                const quiet = 2;
                const viewSize = n + quiet * 2;
                const accent = ["#c2185b", "#1d4ed8", "#047857", "#6d28d9", "#0c1014"][
                  qrColorIdx % 5
                ];
                const rects: Array<{ r: number; c: number }> = [];
                for (let r = 0; r < n; r++) {
                  for (let c = 0; c < n; c++) {
                    if (data[r * n + c]) rects.push({ r, c });
                  }
                }
                return (
                  <Svg width={180} height={180} viewBox={`0 0 ${viewSize} ${viewSize}`}>
                    <Rect width={viewSize} height={viewSize} fill="#ffffff" />
                    {rects.map(({ r, c }) => (
                      <Rect
                        key={`${r}-${c}`}
                        x={c + quiet}
                        y={r + quiet}
                        width={1}
                        height={1}
                        fill={accent}
                      />
                    ))}
                  </Svg>
                );
              })()}
              <Text
                style={{
                  marginTop: 12,
                  fontSize: 17,
                  fontWeight: "800",
                  color:
                    ["#c2185b", "#1d4ed8", "#047857", "#6d28d9", "#0c1014"][qrColorIdx % 5],
                }}
              >
                @{(profile?.username || user?.username || "").toUpperCase()}
              </Text>
            </View>

            <TouchableOpacity
              style={{
                marginTop: 14,
                height: 44,
                borderRadius: 12,
                backgroundColor: "#ffffff",
                justifyContent: "center",
                alignItems: "center",
              }}
              onPress={() => {
                const uname = profile?.username || user?.username || "";
                const shareUrl = `${API_BASE_URL.replace(/\/$/, "")}/${encodeURIComponent(uname)}`;
                Share.share({
                  message: `${shareUrl}`,
                  url: shareUrl,
                }).catch(() => {});
              }}
            >
              <Text style={{ color: "#111111", fontSize: 14, fontWeight: "700" }}>
                {loc.shareProfile}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 24h Note Composer Modal */}
      <Modal
        visible={noteModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setNoteModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              styles.sheetContainer,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(24, insets.bottom + 16),
              },
            ]}
          >
            <View style={[styles.sheetHeader, { borderBottomColor: theme.border }]}>
              <TouchableOpacity onPress={() => setNoteModalVisible(false)}>
                <Text style={{ color: theme.secondaryText, fontSize: 15 }}>{t.cancel}</Text>
              </TouchableOpacity>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>
                {myNote ? loc.editNote : loc.newNote}
              </Text>
              <TouchableOpacity
                disabled={noteSaving || !noteText.trim()}
                onPress={handleSaveNote}
              >
                {noteSaving ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Text
                    style={{
                      color: noteText.trim() ? theme.primary : theme.secondaryText,
                      fontWeight: "700",
                      fontSize: 15,
                    }}
                  >
                    {loc.shareNote}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.noteComposerBody}>
              <View style={styles.notePreviewWrap}>
                <View
                  style={[
                    styles.noteComposerBubble,
                    { backgroundColor: theme.secondaryBg, borderColor: theme.border },
                  ]}
                >
                  <TextInput
                    style={[styles.noteInput, { color: theme.text }]}
                    placeholder={loc.noteInputHint}
                    placeholderTextColor={theme.secondaryText}
                    value={noteText}
                    onChangeText={(v) => setNoteText(v.slice(0, 60))}
                    maxLength={60}
                    multiline
                    autoFocus
                  />
                </View>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.noteComposerAvatar} />
                ) : (
                  <View
                    style={[styles.noteComposerAvatar, { backgroundColor: theme.secondaryBg }]}
                  />
                )}
                <Text style={{ color: theme.secondaryText, fontSize: 12, marginTop: 8 }}>
                  {noteText.length}/60 · {loc.noteHint24h}
                </Text>
              </View>

              <View style={styles.audienceRow}>
                <TouchableOpacity
                  style={[
                    styles.audiencePill,
                    {
                      backgroundColor:
                        noteAudience === "mutual_followers"
                          ? theme.primaryButton
                          : theme.secondaryBg,
                    },
                  ]}
                  onPress={() => setNoteAudience("mutual_followers")}
                >
                  <Ionicons
                    name="people-outline"
                    size={15}
                    color={noteAudience === "mutual_followers" ? "#fff" : theme.text}
                  />
                  <Text
                    style={{
                      color: noteAudience === "mutual_followers" ? "#fff" : theme.text,
                      fontSize: 13,
                      fontWeight: "600",
                    }}
                  >
                    {loc.noteAudienceFollowers}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.audiencePill,
                    {
                      backgroundColor:
                        noteAudience === "close_friends" ? "#1cd14f" : theme.secondaryBg,
                    },
                  ]}
                  onPress={() => setNoteAudience("close_friends")}
                >
                  <Ionicons
                    name="star"
                    size={14}
                    color={noteAudience === "close_friends" ? "#fff" : "#1cd14f"}
                  />
                  <Text
                    style={{
                      color: noteAudience === "close_friends" ? "#fff" : theme.text,
                      fontSize: 13,
                      fontWeight: "600",
                    }}
                  >
                    {loc.noteAudienceCloseFriends}
                  </Text>
                </TouchableOpacity>
              </View>

              {myNote && (
                <TouchableOpacity
                  style={[styles.deleteNoteBtn, { borderColor: theme.danger }]}
                  disabled={noteSaving}
                  onPress={handleDeleteNote}
                >
                  <Text style={{ color: theme.danger, fontWeight: "600", fontSize: 14 }}>
                    {loc.deleteNote}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Connections Modal (Followers / Following) */}
      <Modal
        visible={connModalVisible}
        animationType="slide"
        onRequestClose={() => setConnModalVisible(false)}
      >
        <View
          style={[
            styles.fullModal,
            { backgroundColor: theme.bg, paddingTop: Math.max(12, insets.top) },
          ]}
        >
          <View style={[styles.modalTopBar, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setConnModalVisible(false)} style={styles.iconBtn}>
              <Ionicons name="close" size={26} color={theme.text} />
            </TouchableOpacity>
            <Text style={[styles.modalTopTitle, { color: theme.text }]}>
              {profile?.username || user?.username}
            </Text>
            <View style={styles.iconBtn} />
          </View>

          <View style={[styles.connTabs, { borderBottomColor: theme.border }]}>
            <TouchableOpacity
              style={[
                styles.connTabBtn,
                connType === "followers" && {
                  borderBottomWidth: 2,
                  borderBottomColor: theme.text,
                },
              ]}
              onPress={() => switchConnType("followers")}
            >
              <Text
                style={{
                  color: connType === "followers" ? theme.text : theme.secondaryText,
                  fontWeight: "600",
                  fontSize: 14,
                }}
              >
                {profile?.followerCount ?? 0} {t.followers}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.connTabBtn,
                connType === "following" && {
                  borderBottomWidth: 2,
                  borderBottomColor: theme.text,
                },
              ]}
              onPress={() => switchConnType("following")}
            >
              <Text
                style={{
                  color: connType === "following" ? theme.text : theme.secondaryText,
                  fontWeight: "600",
                  fontSize: 14,
                }}
              >
                {profile?.followingCount ?? 0} {t.followingCount}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.searchWrap}>
            <View style={[styles.searchBox, { backgroundColor: theme.secondaryBg }]}>
              <Ionicons name="search" size={16} color={theme.secondaryText} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder={loc.searchUsers}
                placeholderTextColor={theme.secondaryText}
                value={connQuery}
                onChangeText={setConnQuery}
              />
            </View>
          </View>

          {connLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : (
            <FlatList
              data={filteredConnUsers}
              keyExtractor={(u) => u.id}
              contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 16) }}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Text style={{ color: theme.secondaryText }}>{loc.noConnections}</Text>
                </View>
              }
              renderItem={({ item }) => {
                const uAvatar = resolveMediaUrl(item.avatarUrl);
                return (
                  <TouchableOpacity
                    style={styles.connRow}
                    onPress={() => {
                      setConnModalVisible(false);
                      if (item.username !== user?.username) {
                        router.push(`/user/${encodeURIComponent(item.username)}`);
                      }
                    }}
                  >
                    {uAvatar ? (
                      <Image source={{ uri: uAvatar }} style={styles.connAvatar} />
                    ) : (
                      <View
                        style={[styles.connAvatar, { backgroundColor: theme.secondaryBg }]}
                      />
                    )}
                    <View style={styles.connInfo}>
                      <View style={styles.connNameRow}>
                        <Text
                          style={[styles.connUsername, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {item.username}
                        </Text>
                        {item.isVerified && (
                          <Ionicons name="checkmark-circle" size={14} color="#0095F6" />
                        )}
                      </View>
                      {item.fullName ? (
                        <Text
                          style={[styles.connFullName, { color: theme.secondaryText }]}
                          numberOfLines={1}
                        >
                          {item.fullName}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </Modal>

      {/* Inline Edit Profile Modal */}
      <Modal
        visible={editModalVisible}
        animationType="slide"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={[
            styles.fullModal,
            { backgroundColor: theme.bg, paddingTop: Math.max(12, insets.top) },
          ]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[styles.modalTopBar, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setEditModalVisible(false)}>
              <Text style={{ color: theme.text, fontSize: 15 }}>{t.cancel}</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTopTitle, { color: theme.text }]}>{t.editProfile}</Text>
            <TouchableOpacity
              disabled={editSaving || editUploading}
              onPress={handleSaveProfile}
            >
              {editSaving ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Text style={{ color: theme.primary, fontWeight: "700", fontSize: 15 }}>
                  {t.saveChanges}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.editFormBody,
              { paddingBottom: Math.max(32, insets.bottom + 24) },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.editAvatarWrap}>
              <TouchableOpacity
                onPress={handlePickAvatar}
                disabled={editUploading}
                activeOpacity={0.8}
              >
                {editAvatarPreviewUri ? (
                  <Image source={{ uri: editAvatarPreviewUri }} style={styles.editAvatar} />
                ) : (
                  <View style={[styles.editAvatar, { backgroundColor: theme.secondaryBg }]} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handlePickAvatar}
                disabled={editUploading}
                style={{ marginTop: 10 }}
              >
                <Text style={{ color: theme.primary, fontWeight: "600", fontSize: 14 }}>
                  {editUploading ? loc.uploadingPhoto : t.changePhoto}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>
                {t.fullName}
              </Text>
              <TextInput
                style={[
                  styles.fieldInput,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.elevated,
                    color: theme.text,
                  },
                ]}
                value={editFullName}
                onChangeText={setEditFullName}
                placeholder={t.fullName}
                placeholderTextColor={theme.secondaryText}
                maxLength={80}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>{t.bio}</Text>
              <TextInput
                style={[
                  styles.fieldInput,
                  styles.bioInput,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.elevated,
                    color: theme.text,
                  },
                ]}
                value={editBio}
                onChangeText={setEditBio}
                placeholder={t.bio}
                placeholderTextColor={theme.secondaryText}
                multiline
                maxLength={300}
                textAlignVertical="top"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>
                {t.website}
              </Text>
              <TextInput
                style={[
                  styles.fieldInput,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.elevated,
                    color: theme.text,
                  },
                ]}
                value={editWebsite}
                onChangeText={setEditWebsite}
                placeholder={loc.websitePlaceholder}
                placeholderTextColor={theme.secondaryText}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                maxLength={200}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 16, paddingTop: 22 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatarColumn: { alignItems: "center", position: "relative" },
  noteBubble: {
    maxWidth: 112,
    minWidth: 68,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 0.75,
    marginBottom: 4,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  noteBubbleText: { fontSize: 11, lineHeight: 14, textAlign: "center", fontWeight: "500" },
  noteCloseFriendDot: {
    position: "absolute",
    top: -3,
    right: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#1cd14f",
  },
  noteTailWrap: {
    height: 10,
    width: 40,
    alignItems: "flex-start",
    paddingLeft: 10,
    marginBottom: -4,
    zIndex: 2,
  },
  noteTailLarge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 0.75,
  },
  noteTailSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    borderWidth: 0.75,
    marginLeft: 5,
    marginTop: 1,
  },
  avatar: { width: 82, height: 82, borderRadius: 41 },
  stats: { flexDirection: "row", gap: 22, marginRight: 8, marginTop: 18 },
  statItem: { alignItems: "center" },
  statNum: { fontSize: 17, fontWeight: "700" },
  statLabel: { fontSize: 13, marginTop: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 12 },
  fullName: { fontSize: 15, fontWeight: "600" },
  bio: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  websiteRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  websiteText: { fontSize: 14, fontWeight: "500" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  actionBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  actionBtnText: { fontSize: 13, fontWeight: "600" },
  tabRow: { flexDirection: "row", borderTopWidth: 0.5, borderBottomWidth: 0.5 },
  tabBtn: { flex: 1, height: 44, justifyContent: "center", alignItems: "center" },
  tileBadge: {
    position: "absolute",
    top: 7,
    right: 7,
  },
  tileBadgeIcon: {
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  skeletonRow: { flexDirection: "row" },
  skeletonTile: { flex: 1, aspectRatio: 1, borderWidth: 0.5 },
  empty: { paddingTop: 60, alignItems: "center" },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 0.5,
  },
  sheetTitle: { fontSize: 16, fontWeight: "700" },
  noteComposerBody: { padding: 20, gap: 18 },
  notePreviewWrap: { alignItems: "center" },
  noteComposerBubble: {
    width: "82%",
    minHeight: 74,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: "center",
    marginBottom: 12,
  },
  noteInput: { fontSize: 15, textAlign: "center", maxHeight: 80 },
  noteComposerAvatar: { width: 72, height: 72, borderRadius: 36 },
  audienceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  audiencePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  deleteNoteBtn: {
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  fullModal: { flex: 1 },
  modalTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    height: 48,
    borderBottomWidth: 0.5,
  },
  modalTopTitle: { fontSize: 16, fontWeight: "700" },
  iconBtn: { width: 32, alignItems: "flex-start" },
  connTabs: { flexDirection: "row", borderBottomWidth: 0.5 },
  connTabBtn: { flex: 1, height: 42, justifyContent: "center", alignItems: "center" },
  searchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  centerBox: { paddingTop: 64, alignItems: "center" },
  connRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  connAvatar: { width: 46, height: 46, borderRadius: 23 },
  connInfo: { flex: 1 },
  connNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  connUsername: { fontSize: 14, fontWeight: "600" },
  connFullName: { fontSize: 13, marginTop: 2 },

  editFormBody: { padding: 18, gap: 16 },
  editAvatarWrap: { alignItems: "center", marginVertical: 8 },
  editAvatar: { width: 92, height: 92, borderRadius: 46 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "500" },
  fieldInput: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  bioInput: { height: 96, paddingTop: 12 },
});
