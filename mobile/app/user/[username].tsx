import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  Linking,
  Share,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL, apiFetch, resolveMediaUrl } from "@/lib/api";
import { HighlightsBar } from "@/components/HighlightsBar";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  bio: string | null;
  website?: string | null;
  avatarUrl: string;
  isVerified?: boolean;
  isPrivate: boolean;
  isPrivateRestricted?: boolean;
  isSelf: boolean;
  isFollowing: boolean;
  isRequested?: boolean;
  postCount: number;
  followerCount: number;
  followingCount: number;
  activeNote?: {
    text: string;
    audience: "mutual_followers" | "close_friends";
  } | null;
}

interface GridPost {
  id: string;
  type?: "POST" | "REEL";
  media?: Array<{
    mediaUrl: string;
    thumbnailUrl?: string | null;
    mediaType?: "IMAGE" | "VIDEO";
  }>;
}

interface ConnectionUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified?: boolean;
}

type LocalStrings = {
  privateSubtitle: string;
  noReels: string;
  noConnections: string;
  searchUsers: string;
  blockUser: string;
  unblockUser: string;
  blockConfirmTitle: string;
  blockConfirmMsg: string;
  blockedNotice: string;
  shareProfile: string;
  userBlocked: string;
  userUnblocked: string;
  userNotFound: string;
};

const LOCAL_I18N: Record<MobileLocale, LocalStrings> = {
  "zh-CN": {
    privateSubtitle: "关注此账户即可查看他们的照片和视频。",
    noReels: "暂无 Reels",
    noConnections: "暂无用户",
    searchUsers: "搜索用户...",
    blockUser: "拉黑用户",
    unblockUser: "取消拉黑",
    blockConfirmTitle: "拉黑此用户？",
    blockConfirmMsg: "对方将无法查看你的主页、帖子或快拍，且双方关注关系将被解除。",
    blockedNotice: "你已拉黑此账户",
    shareProfile: "分享主页",
    userBlocked: "已拉黑该用户",
    userUnblocked: "已取消拉黑",
    userNotFound: "未找到该用户",
  },
  "zh-TW": {
    privateSubtitle: "追蹤此帳號即可查看對方的相片和影片。",
    noReels: "尚無 Reels",
    noConnections: "尚無用戶",
    searchUsers: "搜尋用戶...",
    blockUser: "封鎖用戶",
    unblockUser: "解除封鎖",
    blockConfirmTitle: "封鎖此用戶？",
    blockConfirmMsg: "對方將無法查看你的個人檔案、貼文或限時動態，且雙方追蹤關係將解除。",
    blockedNotice: "你已封鎖此帳號",
    shareProfile: "分享個人檔案",
    userBlocked: "已封鎖該用戶",
    userUnblocked: "已解除封鎖",
    userNotFound: "找不到此用戶",
  },
  en: {
    privateSubtitle: "Follow this account to see their photos and videos.",
    noReels: "No Reels yet",
    noConnections: "No users found",
    searchUsers: "Search...",
    blockUser: "Block",
    unblockUser: "Unblock",
    blockConfirmTitle: "Block this user?",
    blockConfirmMsg: "They won't be able to see your profile, posts, or stories, and follows will be removed.",
    blockedNotice: "You have blocked this account",
    shareProfile: "Share this profile",
    userBlocked: "User blocked",
    userUnblocked: "User unblocked",
    userNotFound: "User not found",
  },
  ja: {
    privateSubtitle: "このアカウントをフォローして写真や動画をチェックしましょう。",
    noReels: "リールはまだありません",
    noConnections: "ユーザーがいません",
    searchUsers: "検索...",
    blockUser: "ブロック",
    unblockUser: "ブロックを解除",
    blockConfirmTitle: "このユーザーをブロックしますか？",
    blockConfirmMsg: "プロフィールや投稿、ストーリーズを閲覧できなくなり、フォロー関係も解除されます。",
    blockedNotice: "このアカウントをブロックしています",
    shareProfile: "プロフィールをシェア",
    userBlocked: "ユーザーをブロックしました",
    userUnblocked: "ブロックを解除しました",
    userNotFound: "ユーザーが見つかりません",
  },
  ko: {
    privateSubtitle: "사진 및 동영상을 보려면 이 계정을 팔로우하세요.",
    noReels: "릴스가 없습니다",
    noConnections: "사용자가 없습니다",
    searchUsers: "검색...",
    blockUser: "차단",
    unblockUser: "차단 해제",
    blockConfirmTitle: "이 사용자를 차단하시겠습니까?",
    blockConfirmMsg: "상대방은 회원님의 프로필, 게시물, 스토리를 볼 수 없으며 팔로우가 해제됩니다.",
    blockedNotice: "이 계정을 차단했습니다",
    shareProfile: "프로필 공유",
    userBlocked: "사용자를 차단했습니다",
    userUnblocked: "차단을 해제했습니다",
    userNotFound: "사용자를 찾을 수 없습니다",
  },
};

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const { theme, locale, t } = useTheme();
  const loc = LOCAL_I18N[locale] || LOCAL_I18N["zh-CN"];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tileSize = width / 3;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<GridPost[]>([]);
  const [reels, setReels] = useState<GridPost[]>([]);
  const [activeTab, setActiveTab] = useState<"posts" | "reels">("posts");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);

  // Options sheet modal
  const [optionsVisible, setOptionsVisible] = useState(false);

  // Connections modal
  const [connModalVisible, setConnModalVisible] = useState(false);
  const [connType, setConnType] = useState<"followers" | "following">("followers");
  const [connUsers, setConnUsers] = useState<ConnectionUser[]>([]);
  const [connLoading, setConnLoading] = useState(false);
  const [connQuery, setConnQuery] = useState("");

  const load = useCallback(
    async (isRefresh = false) => {
      if (!username) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      try {
        const { ok, data } = await apiFetch<{
          profile?: UserProfile;
          posts?: GridPost[];
          reels?: GridPost[];
        }>(`/api/users/${encodeURIComponent(username)}`);
        if (ok) {
          if (data.profile) setProfile(data.profile);
          if (Array.isArray(data.posts)) setPosts(data.posts);
          if (Array.isArray(data.reels)) setReels(data.reels);
          setIsBlocked(false);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [username]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const toggleFollow = async () => {
    if (!profile || isBlocked) return;
    const { ok, data } = await apiFetch<{
      isFollowing: boolean;
      isRequested?: boolean;
      followerCount: number;
      error?: string;
    }>(`/api/users/${encodeURIComponent(profile.username)}/follow`, { method: "POST" });
    if (ok) {
      setProfile((p) =>
        p
          ? {
              ...p,
              isFollowing: data.isFollowing,
              isRequested: Boolean(data.isRequested),
              followerCount: data.followerCount,
            }
          : null
      );
      if (data.isFollowing && profile.isPrivateRestricted) {
        load(false);
      }
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const openDirectChat = async () => {
    if (!profile || isBlocked) return;
    const { ok, data } = await apiFetch<{
      conversationId?: string;
      conversation?: { id: string };
      error?: string;
    }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ targetUserId: profile.id }),
    });
    const convId = data.conversationId || data.conversation?.id;
    if (ok && convId) {
      router.push(`/chat/${convId}`);
    } else {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
    }
  };

  const handleShareProfile = async () => {
    if (!profile) return;
    setOptionsVisible(false);
    const url = `${API_BASE_URL}/${encodeURIComponent(profile.username)}`;
    try {
      await Share.share({
        message: `@${profile.username} ${url}`,
        url,
      });
    } catch {
      // ignore cancelled share
    }
  };

  const executeBlockToggle = async () => {
    if (!profile) return;
    setBlockLoading(true);
    try {
      if (isBlocked) {
        const { ok, data } = await apiFetch<{ blocked?: boolean; error?: string }>(
          `/api/users/blocked?userId=${encodeURIComponent(profile.id)}`,
          { method: "DELETE" }
        );
        if (!ok) {
          Alert.alert(t.errorTitle, data.error || t.actionFailed);
          return;
        }
        setIsBlocked(false);
        Alert.alert(t.successTitle, loc.userUnblocked);
        await load(false);
      } else {
        const { ok, data } = await apiFetch<{ blocked?: boolean; error?: string }>(
          "/api/users/blocked",
          {
            method: "POST",
            body: JSON.stringify({ userId: profile.id }),
          }
        );
        if (!ok) {
          Alert.alert(t.errorTitle, data.error || t.actionFailed);
          return;
        }
        setIsBlocked(true);
        setPosts([]);
        setReels([]);
        setProfile((p) =>
          p ? { ...p, isFollowing: false, isRequested: false } : null
        );
        Alert.alert(t.successTitle, loc.userBlocked);
      }
    } finally {
      setBlockLoading(false);
    }
  };

  const handleBlockPress = () => {
    setOptionsVisible(false);
    if (!profile) return;
    if (isBlocked) {
      executeBlockToggle();
      return;
    }
    Alert.alert(loc.blockConfirmTitle, loc.blockConfirmMsg, [
      { text: t.cancel, style: "cancel" },
      {
        text: loc.blockUser,
        style: "destructive",
        onPress: executeBlockToggle,
      },
    ]);
  };

  const fetchConnections = useCallback(
    async (type: "followers" | "following") => {
      if (!profile?.username) return;
      setConnLoading(true);
      try {
        const { ok, data } = await apiFetch<{ users?: ConnectionUser[] }>(
          `/api/users/${encodeURIComponent(profile.username)}/connections?type=${type}`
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
    [profile?.username]
  );

  const openConnectionsModal = (type: "followers" | "following") => {
    if (!profile || profile.isPrivateRestricted || isBlocked) return;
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

  const openWebsite = (url: string) => {
    const target = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    Linking.openURL(target).catch(() => {});
  };

  const avatarUri = resolveMediaUrl(profile?.avatarUrl);
  const activeList =
    profile?.isPrivateRestricted || isBlocked
      ? []
      : activeTab === "posts"
      ? posts
      : reels;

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
      <Stack.Screen
        options={{
          title: profile?.username || username || "",
          headerStyle: { backgroundColor: theme.bg },
          headerTintColor: theme.text,
          headerRight: () =>
            profile && !profile.isSelf ? (
              <TouchableOpacity
                onPress={() => setOptionsVisible(true)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={{ paddingHorizontal: 4 }}
              >
                <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
              </TouchableOpacity>
            ) : null,
        }}
      />

      <FlatList
        data={activeList}
        numColumns={3}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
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
          profile ? (
            <View>
              <View style={[styles.header, { borderBottomColor: theme.border }]}>
                <View style={styles.topRow}>
                  <View style={styles.avatarWrap}>
                    {profile.activeNote && !isBlocked && (
                      <View
                        style={[
                          styles.noteBubble,
                          { backgroundColor: theme.elevated, borderColor: theme.border },
                        ]}
                      >
                        <Text
                          numberOfLines={2}
                          style={[styles.noteBubbleText, { color: theme.text }]}
                        >
                          {profile.activeNote.text}
                        </Text>
                      </View>
                    )}
                    {avatarUri ? (
                      <Image source={{ uri: avatarUri }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                  </View>

                  <View style={styles.stats}>
                    <View style={styles.statItem}>
                      <Text style={[styles.statNum, { color: theme.text }]}>
                        {profile.postCount}
                      </Text>
                      <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                        {t.posts}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.statItem}
                      activeOpacity={profile.isPrivateRestricted || isBlocked ? 1 : 0.7}
                      onPress={() => openConnectionsModal("followers")}
                    >
                      <Text style={[styles.statNum, { color: theme.text }]}>
                        {profile.followerCount}
                      </Text>
                      <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                        {t.followers}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.statItem}
                      activeOpacity={profile.isPrivateRestricted || isBlocked ? 1 : 0.7}
                      onPress={() => openConnectionsModal("following")}
                    >
                      <Text style={[styles.statNum, { color: theme.text }]}>
                        {profile.followingCount}
                      </Text>
                      <Text style={[styles.statLabel, { color: theme.secondaryText }]}>
                        {t.followingCount}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.nameRow}>
                  <Text style={[styles.fullName, { color: theme.text }]}>
                    {profile.fullName}
                  </Text>
                  {profile.isVerified && (
                    <Ionicons name="checkmark-circle" size={16} color="#0095F6" />
                  )}
                </View>

                {profile.bio ? (
                  <Text style={[styles.bio, { color: theme.text }]}>{profile.bio}</Text>
                ) : null}

                {profile.website ? (
                  <TouchableOpacity
                    style={styles.websiteRow}
                    onPress={() => openWebsite(profile.website!)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="link-outline" size={14} color={theme.primary} />
                    <Text
                      style={[styles.websiteText, { color: theme.primary }]}
                      numberOfLines={1}
                    >
                      {profile.website.replace(/^https?:\/\//i, "")}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {!profile.isSelf && !isBlocked && (
                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={[
                        styles.btn,
                        {
                          backgroundColor:
                            profile.isFollowing || profile.isRequested
                              ? theme.secondaryBg
                              : theme.primaryButton,
                        },
                      ]}
                      onPress={toggleFollow}
                    >
                      <Text
                        style={{
                          color:
                            profile.isFollowing || profile.isRequested ? theme.text : "#fff",
                          fontWeight: "600",
                          fontSize: 14,
                        }}
                      >
                        {profile.isFollowing
                          ? t.following
                          : profile.isRequested
                          ? t.requested
                          : t.follow}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.btn, { backgroundColor: theme.secondaryBg }]}
                      onPress={openDirectChat}
                    >
                      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 14 }}>
                        {t.messageBtn}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {isBlocked && (
                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={[styles.btn, { backgroundColor: theme.primaryButton }]}
                      disabled={blockLoading}
                      onPress={executeBlockToggle}
                    >
                      {blockLoading ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={{ color: "#fff", fontWeight: "600", fontSize: 14 }}>
                          {loc.unblockUser}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
                {!isBlocked && !profile.isPrivateRestricted && (
                  <HighlightsBar
                    username={profile.username}
                    isOwner={Boolean(profile.isSelf)}
                    posts={posts}
                  />
                )}
              </View>

              {/* Posts / Reels tabs */}
              {!profile.isPrivateRestricted && !isBlocked && (
                <View style={[styles.tabRow, { borderBottomColor: theme.border }]}>
                  <TouchableOpacity
                    style={[
                      styles.tabBtn,
                      activeTab === "posts" && {
                        borderBottomWidth: 2,
                        borderBottomColor: theme.text,
                      },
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
                      activeTab === "reels" && {
                        borderBottomWidth: 2,
                        borderBottomColor: theme.text,
                      },
                    ]}
                    onPress={() => setActiveTab("reels")}
                  >
                    <Ionicons
                      name={activeTab === "reels" ? "film" : "film-outline"}
                      size={22}
                      color={activeTab === "reels" ? theme.text : theme.secondaryText}
                    />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : null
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
              {(isReel || isCarousel) && (
                <View style={styles.tileBadge} pointerEvents="none">
                  <Ionicons
                    name={isReel ? "film" : "copy"}
                    size={16}
                    color="#ffffff"
                    style={styles.tileBadgeIcon}
                  />
                </View>
              )}
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingTop: 64, alignItems: "center" }}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : !profile ? (
            <View style={styles.privateBox}>
              <Ionicons name="person-outline" size={38} color={theme.secondaryText} />
              <Text style={{ color: theme.secondaryText, fontSize: 15 }}>
                {loc.userNotFound}
              </Text>
            </View>
          ) : isBlocked ? (
            <View style={styles.privateBox}>
              <View style={[styles.lockCircle, { borderColor: theme.border }]}>
                <Ionicons name="ban-outline" size={30} color={theme.danger} />
              </View>
              <Text style={[styles.privateTitle, { color: theme.text }]}>
                {loc.blockedNotice}
              </Text>
            </View>
          ) : profile.isPrivateRestricted ? (
            <View style={styles.privateBox}>
              <View style={[styles.lockCircle, { borderColor: theme.border }]}>
                <Ionicons name="lock-closed-outline" size={30} color={theme.text} />
              </View>
              <Text style={[styles.privateTitle, { color: theme.text }]}>
                {t.privateAccount}
              </Text>
              <Text style={[styles.privateSubtitle, { color: theme.secondaryText }]}>
                {loc.privateSubtitle}
              </Text>
            </View>
          ) : (
            <View style={{ paddingTop: 64, alignItems: "center" }}>
              <Ionicons
                name={activeTab === "reels" ? "film-outline" : "camera-outline"}
                size={34}
                color={theme.secondaryText}
              />
              <Text style={{ color: theme.secondaryText, marginTop: 10 }}>
                {activeTab === "reels" ? loc.noReels : t.noPosts}
              </Text>
            </View>
          )
        }
      />

      {/* Options Bottom Sheet (Block / Share / Cancel) */}
      <Modal
        visible={optionsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setOptionsVisible(false)}
      >
        <TouchableOpacity
          style={styles.sheetBackdrop}
          activeOpacity={1}
          onPress={() => setOptionsVisible(false)}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <TouchableOpacity
              style={[styles.sheetAction, { borderBottomColor: theme.border }]}
              onPress={handleBlockPress}
            >
              <Ionicons
                name={isBlocked ? "checkmark-circle-outline" : "ban-outline"}
                size={20}
                color={isBlocked ? theme.text : theme.danger}
              />
              <Text
                style={[
                  styles.sheetActionText,
                  { color: isBlocked ? theme.text : theme.danger, fontWeight: "600" },
                ]}
              >
                {isBlocked ? loc.unblockUser : loc.blockUser}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetAction, { borderBottomColor: theme.border }]}
              onPress={handleShareProfile}
            >
              <Ionicons name="share-outline" size={20} color={theme.text} />
              <Text style={[styles.sheetActionText, { color: theme.text }]}>
                {loc.shareProfile}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetAction, { borderBottomWidth: 0 }]}
              onPress={() => setOptionsVisible(false)}
            >
              <Text style={[styles.sheetCancelText, { color: theme.secondaryText }]}>
                {t.cancel}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Connections Modal */}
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
              {profile?.username || username}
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
                      if (item.username === currentUser?.username) {
                        router.push("/(tabs)/profile");
                      } else if (item.username !== profile?.username) {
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 16, borderBottomWidth: 0.5 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatarWrap: { alignItems: "center" },
  noteBubble: {
    maxWidth: 108,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 0.75,
    marginBottom: 4,
  },
  noteBubbleText: { fontSize: 11, lineHeight: 14, textAlign: "center" },
  avatar: { width: 82, height: 82, borderRadius: 41 },
  stats: { flexDirection: "row", gap: 22, marginRight: 8 },
  statItem: { alignItems: "center" },
  statNum: { fontSize: 17, fontWeight: "700" },
  statLabel: { fontSize: 13, marginTop: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 12 },
  fullName: { fontSize: 15, fontWeight: "600" },
  bio: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  websiteRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  websiteText: { fontSize: 14, fontWeight: "500" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: { flex: 1, height: 36, borderRadius: 9, justifyContent: "center", alignItems: "center" },
  tabRow: { flexDirection: "row", borderBottomWidth: 0.5 },
  tabBtn: { flex: 1, height: 44, justifyContent: "center", alignItems: "center" },
  tileBadge: { position: "absolute", top: 7, right: 7 },
  tileBadgeIcon: {
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  privateBox: {
    paddingTop: 56,
    paddingHorizontal: 32,
    alignItems: "center",
    gap: 10,
  },
  lockCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  privateTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  privateSubtitle: { fontSize: 13, lineHeight: 19, textAlign: "center" },

  // Options sheet
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 10,
  },
  sheetAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 15,
    borderBottomWidth: 0.5,
  },
  sheetActionText: { fontSize: 15 },
  sheetCancelText: { fontSize: 15, fontWeight: "600", width: "100%", textAlign: "center" },

  // Connections modal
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
});
