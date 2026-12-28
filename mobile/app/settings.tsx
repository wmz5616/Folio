import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  FlatList,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { MOBILE_LOCALE_LIST, type MobileLocale } from "@/lib/i18n";

interface BlockedUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified?: boolean;
}

interface CloseFriendUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified?: boolean;
  isCloseFriend: boolean;
}

type LocalStrings = {
  sectionPrivacy: string;
  sectionPreferences: string;
  sectionSecurity: string;
  sectionLogin: string;
  accountPrivacy: string;
  accountPrivacyDesc: string;
  blockedAccounts: string;
  noBlockedAccounts: string;
  unblock: string;
  closeFriends: string;
  closeFriendsDesc: string;
  noCloseFriendsCandidates: string;
  searchUsers: string;
  appearance: string;
  lightMode: string;
  darkModeLabel: string;
  selectLanguage: string;
  changePasswordDesc: string;
  deleteAccountDesc: string;
  deleteAccountWarning: string;
  enterPasswordToConfirm: string;
  logoutConfirmTitle: string;
  logoutConfirmMsg: string;
  peopleCount: string;
};

const LOCAL_I18N: Record<MobileLocale, LocalStrings> = {
  "zh-CN": {
    sectionPrivacy: "隐私与谁可以看到你的内容",
    sectionPreferences: "外观与语言",
    sectionSecurity: "账号与安全",
    sectionLogin: "登录",
    accountPrivacy: "账号隐私",
    accountPrivacyDesc: "仅批准的粉丝可以查看你的帖子与快拍",
    blockedAccounts: "已拉黑的账号",
    noBlockedAccounts: "暂无已拉黑的账号",
    unblock: "取消拉黑",
    closeFriends: "挚友",
    closeFriendsDesc: "管理可查看挚友快拍与便利贴的好友",
    noCloseFriendsCandidates: "未找到用户",
    searchUsers: "搜索用户...",
    appearance: "外观主题",
    lightMode: "浅色模式",
    darkModeLabel: "深色模式",
    selectLanguage: "选择语言",
    changePasswordDesc: "定期更新密码以保护账号安全",
    deleteAccountDesc: "永久移除你的账号与所有内容",
    deleteAccountWarning: "此操作不可撤销。请输入当前密码以确认永久注销账号。",
    enterPasswordToConfirm: "输入当前密码确认",
    logoutConfirmTitle: "退出登录？",
    logoutConfirmMsg: "确定要退出当前账号吗？",
    peopleCount: "人",
  },
  "zh-TW": {
    sectionPrivacy: "隱私與內容可見範圍",
    sectionPreferences: "外觀與語言",
    sectionSecurity: "帳號與安全",
    sectionLogin: "登入",
    accountPrivacy: "帳號隱私",
    accountPrivacyDesc: "僅核准的粉絲可以查看你的貼文與限時動態",
    blockedAccounts: "已封鎖的帳號",
    noBlockedAccounts: "尚無已封鎖的帳號",
    unblock: "解除封鎖",
    closeFriends: "摯友",
    closeFriendsDesc: "管理可查看摯友限時動態與便利貼的好友",
    noCloseFriendsCandidates: "找不到用戶",
    searchUsers: "搜尋用戶...",
    appearance: "外觀主題",
    lightMode: "淺色模式",
    darkModeLabel: "深色模式",
    selectLanguage: "選擇語言",
    changePasswordDesc: "定期更新密碼以保護帳號安全",
    deleteAccountDesc: "永久移除你的帳號與所有內容",
    deleteAccountWarning: "此動作無法復原。請輸入目前密碼以確認永久刪除帳號。",
    enterPasswordToConfirm: "輸入目前密碼確認",
    logoutConfirmTitle: "登出？",
    logoutConfirmMsg: "確定要登出目前帳號嗎？",
    peopleCount: "人",
  },
  en: {
    sectionPrivacy: "Who can see your content",
    sectionPreferences: "Your app and media",
    sectionSecurity: "Account & security",
    sectionLogin: "Login",
    accountPrivacy: "Account privacy",
    accountPrivacyDesc: "Only approved followers can see your posts and stories",
    blockedAccounts: "Blocked",
    noBlockedAccounts: "No blocked accounts",
    unblock: "Unblock",
    closeFriends: "Close Friends",
    closeFriendsDesc: "Manage who sees your Close Friends stories and notes",
    noCloseFriendsCandidates: "No users found",
    searchUsers: "Search...",
    appearance: "Appearance",
    lightMode: "Light",
    darkModeLabel: "Dark",
    selectLanguage: "Select language",
    changePasswordDesc: "Update your password to keep your account secure",
    deleteAccountDesc: "Permanently remove your account and all data",
    deleteAccountWarning: "This action cannot be undone. Enter your current password to permanently delete your account.",
    enterPasswordToConfirm: "Enter current password",
    logoutConfirmTitle: "Log out?",
    logoutConfirmMsg: "Are you sure you want to log out of your account?",
    peopleCount: "people",
  },
  ja: {
    sectionPrivacy: "コンテンツの公開範囲",
    sectionPreferences: "アプリと表示設定",
    sectionSecurity: "アカウントとセキュリティ",
    sectionLogin: "ログイン",
    accountPrivacy: "アカウントのプライバシー",
    accountPrivacyDesc: "承認したフォロワーのみ投稿やストーリーズを閲覧できます",
    blockedAccounts: "ブロック済みアカウント",
    noBlockedAccounts: "ブロック済みのアカウントはありません",
    unblock: "解除",
    closeFriends: "親しい友達",
    closeFriendsDesc: "親しい友達向けのストーリーズ・ノートを共有する相手",
    noCloseFriendsCandidates: "ユーザーが見つかりません",
    searchUsers: "検索...",
    appearance: "外観モード",
    lightMode: "ライト",
    darkModeLabel: "ダーク",
    selectLanguage: "言語を選択",
    changePasswordDesc: "アカウント保護のためパスワードを変更します",
    deleteAccountDesc: "アカウントとすべてのデータを完全に削除します",
    deleteAccountWarning: "この操作は取り消せません。完全に削除するには現在のパスワードを入力してください。",
    enterPasswordToConfirm: "現在のパスワードを入力",
    logoutConfirmTitle: "ログアウトしますか？",
    logoutConfirmMsg: "現在のアカウントからログアウトしますか？",
    peopleCount: "人",
  },
  ko: {
    sectionPrivacy: "내 콘텐츠를 볼 수 있는 사람",
    sectionPreferences: "앱 및 환경설정",
    sectionSecurity: "계정 및 보안",
    sectionLogin: "로그인",
    accountPrivacy: "계정 공개 범위",
    accountPrivacyDesc: "승인된 팔로워만 게시물과 스토리를 볼 수 있습니다",
    blockedAccounts: "차단된 계정",
    noBlockedAccounts: "차단된 계정이 없습니다",
    unblock: "차단 해제",
    closeFriends: "친한 친구",
    closeFriendsDesc: "친한 친구 스토리와 메모를 볼 수 있는 사용자 관리",
    noCloseFriendsCandidates: "사용자를 찾을 수 없습니다",
    searchUsers: "검색...",
    appearance: "화면 테마",
    lightMode: "라이트 모드",
    darkModeLabel: "다크 모드",
    selectLanguage: "언어 선택",
    changePasswordDesc: "계정 보안을 위해 비밀번호를 변경하세요",
    deleteAccountDesc: "계정과 모든 데이터를 영구적으로 삭제합니다",
    deleteAccountWarning: "이 작업은 되돌릴 수 없습니다. 영구 삭제하려면 현재 비밀번호를 입력하세요.",
    enterPasswordToConfirm: "현재 비밀번호 입력",
    logoutConfirmTitle: "로그아웃할까요?",
    logoutConfirmMsg: "현재 계정에서 로그아웃하시겠습니까?",
    peopleCount: "명",
  },
};

export default function SettingsScreen() {
  const { user, refreshMe, logout } = useAuth();
  const { theme, toggleTheme, locale, setLocale, t } = useTheme();
  const loc = LOCAL_I18N[locale] || LOCAL_I18N["zh-CN"];
  const insets = useSafeAreaInsets();

  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [privacyUpdating, setPrivacyUpdating] = useState(false);

  // Blocked Accounts Modal
  const [blockedModalVisible, setBlockedModalVisible] = useState(false);
  const [blockedList, setBlockedList] = useState<BlockedUser[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);

  // Close Friends Modal
  const [cfModalVisible, setCfModalVisible] = useState(false);
  const [cfUsers, setCfUsers] = useState<CloseFriendUser[]>([]);
  const [cfCount, setCfCount] = useState<number | null>(null);
  const [cfLoading, setCfLoading] = useState(false);
  const [cfQuery, setCfQuery] = useState("");

  // Language Modal
  const [langModalVisible, setLangModalVisible] = useState(false);

  // Change Password Modal
  const [pwModalVisible, setPwModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);

  // Delete Account Modal
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setIsPrivate(Boolean(user?.isPrivate));
  }, [user?.isPrivate]);

  const handleTogglePrivacy = async (nextVal: boolean) => {
    setIsPrivate(nextVal);
    setPrivacyUpdating(true);
    try {
      const { ok, data } = await apiFetch<{ error?: string }>("/api/users/profile", {
        method: "PATCH",
        body: JSON.stringify({ isPrivate: nextVal }),
      });
      if (!ok) {
        setIsPrivate(!nextVal);
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      await refreshMe();
    } finally {
      setPrivacyUpdating(false);
    }
  };

  const loadBlocked = useCallback(async () => {
    setBlockedLoading(true);
    try {
      const { ok, data } = await apiFetch<{ blocked?: BlockedUser[] }>("/api/users/blocked");
      if (ok && Array.isArray(data.blocked)) {
        setBlockedList(data.blocked);
      } else {
        setBlockedList([]);
      }
    } finally {
      setBlockedLoading(false);
    }
  }, []);

  const openBlockedModal = () => {
    setBlockedModalVisible(true);
    loadBlocked();
  };

  const handleUnblock = async (userId: string) => {
    const { ok, data } = await apiFetch<{ error?: string }>(
      `/api/users/blocked?userId=${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
    if (!ok) {
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
      return;
    }
    setBlockedList((prev) => prev.filter((u) => u.id !== userId));
  };

  const loadCloseFriends = useCallback(async (q = "") => {
    setCfLoading(true);
    try {
      const queryStr = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const { ok, data } = await apiFetch<{
        users?: CloseFriendUser[];
        closeFriendCount?: number;
      }>(`/api/users/close-friends${queryStr}`);
      if (ok) {
        if (Array.isArray(data.users)) setCfUsers(data.users);
        if (typeof data.closeFriendCount === "number") setCfCount(data.closeFriendCount);
      }
    } finally {
      setCfLoading(false);
    }
  }, []);

  const openCloseFriendsModal = () => {
    setCfQuery("");
    setCfModalVisible(true);
    loadCloseFriends("");
  };

  const handleToggleCloseFriend = async (friendId: string) => {
    setCfUsers((prev) =>
      prev.map((u) => (u.id === friendId ? { ...u, isCloseFriend: !u.isCloseFriend } : u))
    );
    const { ok, data } = await apiFetch<{ isCloseFriend?: boolean; error?: string }>(
      "/api/users/close-friends",
      {
        method: "POST",
        body: JSON.stringify({ friendId }),
      }
    );
    if (!ok) {
      // rollback
      setCfUsers((prev) =>
        prev.map((u) => (u.id === friendId ? { ...u, isCloseFriend: !u.isCloseFriend } : u))
      );
      Alert.alert(t.errorTitle, data.error || t.actionFailed);
      return;
    }
    setCfCount((c) => {
      if (c === null) return null;
      return data.isCloseFriend ? c + 1 : Math.max(0, c - 1);
    });
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword) {
      Alert.alert(t.errorTitle, t.fillAllFields);
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert(t.errorTitle, t.passwordTooShort);
      return;
    }
    setPwSaving(true);
    try {
      const { ok, data } = await apiFetch<{ error?: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword, locale }),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setPwModalVisible(false);
      Alert.alert(t.successTitle, t.passwordChanged);
    } finally {
      setPwSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      Alert.alert(t.errorTitle, loc.enterPasswordToConfirm);
      return;
    }
    setDeleting(true);
    try {
      const { ok, data } = await apiFetch<{ error?: string }>("/api/auth/delete-account", {
        method: "POST",
        body: JSON.stringify({ password: deletePassword, locale }),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      setDeleteModalVisible(false);
      await logout();
    } finally {
      setDeleting(false);
    }
  };

  const handleLogoutPress = () => {
    Alert.alert(loc.logoutConfirmTitle, loc.logoutConfirmMsg, [
      { text: t.cancel, style: "cancel" },
      { text: t.logout, style: "destructive", onPress: () => logout() },
    ]);
  };

  const currentLocaleLabel =
    MOBILE_LOCALE_LIST.find((l) => l.code === locale)?.label || locale;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Stack.Screen
        options={{
          title: t.settings,
          headerStyle: { backgroundColor: theme.bg },
          headerTintColor: theme.text,
        }}
      />

      <ScrollView
        style={[styles.container, { backgroundColor: theme.bg }]}
        contentContainerStyle={{
          paddingVertical: 14,
          paddingHorizontal: 16,
          gap: 22,
          paddingBottom: Math.max(44, insets.bottom + 28),
        }}
      >
        {/* Group 1: Privacy & Connections */}
        <View style={styles.group}>
          <Text style={[styles.groupHeader, { color: theme.secondaryText }]}>
            {loc.sectionPrivacy}
          </Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.elevated, borderColor: theme.border },
            ]}
          >
            <View style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={styles.rowIconWrap}>
                <Ionicons name="lock-closed-outline" size={22} color={theme.text} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {loc.accountPrivacy}
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.secondaryText }]}>
                  {loc.accountPrivacyDesc}
                </Text>
              </View>
              <Switch
                value={isPrivate}
                disabled={privacyUpdating}
                onValueChange={handleTogglePrivacy}
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor="#ffffff"
              />
            </View>

            <TouchableOpacity
              style={[styles.row, { borderBottomColor: theme.border }]}
              onPress={openCloseFriendsModal}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="star-outline" size={22} color="#1cd14f" />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {loc.closeFriends}
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.secondaryText }]}>
                  {loc.closeFriendsDesc}
                </Text>
              </View>
              {cfCount !== null && (
                <Text style={[styles.rowValue, { color: theme.secondaryText }]}>
                  {cfCount}
                </Text>
              )}
              <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.row, { borderBottomWidth: 0 }]}
              onPress={openBlockedModal}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="ban-outline" size={22} color={theme.text} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {loc.blockedAccounts}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Group 2: Preferences (Appearance & Language) */}
        <View style={styles.group}>
          <Text style={[styles.groupHeader, { color: theme.secondaryText }]}>
            {loc.sectionPreferences}
          </Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.elevated, borderColor: theme.border },
            ]}
          >
            <View style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={styles.rowIconWrap}>
                <Ionicons
                  name={theme.mode === "dark" ? "moon-outline" : "sunny-outline"}
                  size={22}
                  color={theme.text}
                />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {loc.appearance}
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.secondaryText }]}>
                  {theme.mode === "dark" ? loc.darkModeLabel : loc.lightMode}
                </Text>
              </View>
              <Switch
                value={theme.mode === "dark"}
                onValueChange={toggleTheme}
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor="#ffffff"
              />
            </View>

            <TouchableOpacity
              style={[styles.row, { borderBottomWidth: 0 }]}
              onPress={() => setLangModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="globe-outline" size={22} color={theme.text} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>{t.language}</Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.secondaryText }]}>
                {currentLocaleLabel}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Group 3: Security & Account */}
        <View style={styles.group}>
          <Text style={[styles.groupHeader, { color: theme.secondaryText }]}>
            {loc.sectionSecurity}
          </Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.elevated, borderColor: theme.border },
            ]}
          >
            <TouchableOpacity
              style={[styles.row, { borderBottomColor: theme.border }]}
              onPress={() => {
                setCurrentPassword("");
                setNewPassword("");
                setPwModalVisible(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="key-outline" size={22} color={theme.text} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {t.changePassword}
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.secondaryText }]}>
                  {loc.changePasswordDesc}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.row, { borderBottomWidth: 0 }]}
              onPress={() => {
                setDeletePassword("");
                setDeleteModalVisible(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="trash-outline" size={22} color={theme.danger} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.danger }]}>
                  {t.deleteAccount}
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.secondaryText }]}>
                  {loc.deleteAccountDesc}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.secondaryText} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Group 4: Log Out */}
        <View style={styles.group}>
          <Text style={[styles.groupHeader, { color: theme.secondaryText }]}>
            {loc.sectionLogin}
          </Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.elevated, borderColor: theme.border },
            ]}
          >
            <TouchableOpacity
              style={[styles.row, { borderBottomWidth: 0 }]}
              onPress={handleLogoutPress}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconWrap}>
                <Ionicons name="log-out-outline" size={22} color={theme.danger} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.danger, fontWeight: "600" }]}>
                  {t.logout}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Blocked Accounts Modal */}
      <Modal
        visible={blockedModalVisible}
        animationType="slide"
        onRequestClose={() => setBlockedModalVisible(false)}
      >
        <View
          style={[
            styles.fullModal,
            { backgroundColor: theme.bg, paddingTop: Math.max(12, insets.top) },
          ]}
        >
          <View style={[styles.modalTopBar, { borderBottomColor: theme.border }]}>
            <TouchableOpacity
              onPress={() => setBlockedModalVisible(false)}
              style={styles.iconBtn}
            >
              <Ionicons name="close" size={26} color={theme.text} />
            </TouchableOpacity>
            <Text style={[styles.modalTopTitle, { color: theme.text }]}>
              {loc.blockedAccounts}
            </Text>
            <View style={styles.iconBtn} />
          </View>

          {blockedLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : (
            <FlatList
              data={blockedList}
              keyExtractor={(u) => u.id}
              contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 16) }}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Ionicons name="ban-outline" size={36} color={theme.secondaryText} />
                  <Text style={{ color: theme.secondaryText, marginTop: 10 }}>
                    {loc.noBlockedAccounts}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const uri = resolveMediaUrl(item.avatarUrl);
                return (
                  <View style={styles.userRow}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.userAvatar} />
                    ) : (
                      <View style={[styles.userAvatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                    <View style={styles.userInfo}>
                      <View style={styles.userNameRow}>
                        <Text style={[styles.userUsername, { color: theme.text }]} numberOfLines={1}>
                          {item.username}
                        </Text>
                        {item.isVerified && (
                          <Ionicons name="checkmark-circle" size={14} color="#0095F6" />
                        )}
                      </View>
                      {item.fullName ? (
                        <Text
                          style={[styles.userFullName, { color: theme.secondaryText }]}
                          numberOfLines={1}
                        >
                          {item.fullName}
                        </Text>
                      ) : null}
                    </View>
                    <TouchableOpacity
                      style={[styles.unblockBtn, { backgroundColor: theme.secondaryBg }]}
                      onPress={() => handleUnblock(item.id)}
                    >
                      <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>
                        {loc.unblock}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              }}
            />
          )}
        </View>
      </Modal>

      {/* Close Friends Modal */}
      <Modal
        visible={cfModalVisible}
        animationType="slide"
        onRequestClose={() => setCfModalVisible(false)}
      >
        <View
          style={[
            styles.fullModal,
            { backgroundColor: theme.bg, paddingTop: Math.max(12, insets.top) },
          ]}
        >
          <View style={[styles.modalTopBar, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setCfModalVisible(false)} style={styles.iconBtn}>
              <Ionicons name="close" size={26} color={theme.text} />
            </TouchableOpacity>
            <Text style={[styles.modalTopTitle, { color: theme.text }]}>
              {loc.closeFriends}
              {cfCount !== null ? ` (${cfCount})` : ""}
            </Text>
            <View style={styles.iconBtn} />
          </View>

          <View style={styles.searchWrap}>
            <View style={[styles.searchBox, { backgroundColor: theme.secondaryBg }]}>
              <Ionicons name="search" size={16} color={theme.secondaryText} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder={loc.searchUsers}
                placeholderTextColor={theme.secondaryText}
                value={cfQuery}
                onChangeText={(v) => {
                  setCfQuery(v);
                  loadCloseFriends(v);
                }}
              />
            </View>
          </View>

          {cfLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={theme.text} />
            </View>
          ) : (
            <FlatList
              data={cfUsers}
              keyExtractor={(u) => u.id}
              contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 16) }}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Text style={{ color: theme.secondaryText }}>
                    {loc.noCloseFriendsCandidates}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const uri = resolveMediaUrl(item.avatarUrl);
                return (
                  <TouchableOpacity
                    style={styles.userRow}
                    activeOpacity={0.7}
                    onPress={() => handleToggleCloseFriend(item.id)}
                  >
                    {uri ? (
                      <Image source={{ uri }} style={styles.userAvatar} />
                    ) : (
                      <View style={[styles.userAvatar, { backgroundColor: theme.secondaryBg }]} />
                    )}
                    <View style={styles.userInfo}>
                      <View style={styles.userNameRow}>
                        <Text style={[styles.userUsername, { color: theme.text }]} numberOfLines={1}>
                          {item.username}
                        </Text>
                        {item.isVerified && (
                          <Ionicons name="checkmark-circle" size={14} color="#0095F6" />
                        )}
                      </View>
                      {item.fullName ? (
                        <Text
                          style={[styles.userFullName, { color: theme.secondaryText }]}
                          numberOfLines={1}
                        >
                          {item.fullName}
                        </Text>
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.cfCheckCircle,
                        {
                          backgroundColor: item.isCloseFriend ? "#1cd14f" : "transparent",
                          borderColor: item.isCloseFriend ? "#1cd14f" : theme.border,
                        },
                      ]}
                    >
                      {item.isCloseFriend && (
                        <Ionicons name="checkmark" size={15} color="#ffffff" />
                      )}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </Modal>

      {/* Language Selector Modal (5 locales) */}
      <Modal
        visible={langModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLangModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.sheetBackdrop}
          activeOpacity={1}
          onPress={() => setLangModalVisible(false)}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(20, insets.bottom + 14),
              },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetHeading, { color: theme.text }]}>
              {loc.selectLanguage}
            </Text>
            {MOBILE_LOCALE_LIST.map((item, idx) => {
              const selected = locale === item.code;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[
                    styles.langOptionRow,
                    {
                      borderBottomColor: theme.border,
                      borderBottomWidth: idx === MOBILE_LOCALE_LIST.length - 1 ? 0 : 0.5,
                    },
                  ]}
                  onPress={async () => {
                    await setLocale(item.code);
                    setLangModalVisible(false);
                  }}
                >
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 15,
                      fontWeight: selected ? "700" : "400",
                    }}
                  >
                    {item.label}
                  </Text>
                  <Ionicons
                    name={selected ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={selected ? theme.primary : theme.border}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={pwModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPwModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              styles.formSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(24, insets.bottom + 16),
              },
            ]}
          >
            <View style={[styles.formSheetHeader, { borderBottomColor: theme.border }]}>
              <TouchableOpacity onPress={() => setPwModalVisible(false)}>
                <Text style={{ color: theme.secondaryText, fontSize: 15 }}>{t.cancel}</Text>
              </TouchableOpacity>
              <Text style={[styles.modalTopTitle, { color: theme.text }]}>
                {t.changePassword}
              </Text>
              <View style={{ width: 44 }} />
            </View>
            <View style={styles.formSheetBody}>
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.bg,
                    color: theme.text,
                  },
                ]}
                placeholder={t.currentPassword}
                placeholderTextColor={theme.secondaryText}
                secureTextEntry
                value={currentPassword}
                onChangeText={setCurrentPassword}
              />
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.bg,
                    color: theme.text,
                  },
                ]}
                placeholder={t.newPassword}
                placeholderTextColor={theme.secondaryText}
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.primaryButton },
                  pwSaving && { opacity: 0.6 },
                ]}
                disabled={pwSaving}
                onPress={handleChangePassword}
              >
                {pwSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>
                    {t.changePassword}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Account Confirmation Modal */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              styles.formSheet,
              {
                backgroundColor: theme.elevated,
                paddingBottom: Math.max(24, insets.bottom + 16),
              },
            ]}
          >
            <View style={[styles.formSheetHeader, { borderBottomColor: theme.border }]}>
              <TouchableOpacity onPress={() => setDeleteModalVisible(false)}>
                <Text style={{ color: theme.secondaryText, fontSize: 15 }}>{t.cancel}</Text>
              </TouchableOpacity>
              <Text style={[styles.modalTopTitle, { color: theme.danger }]}>
                {t.deleteAccount}
              </Text>
              <View style={{ width: 44 }} />
            </View>
            <View style={styles.formSheetBody}>
              <Text style={{ color: theme.secondaryText, fontSize: 14, lineHeight: 20 }}>
                {loc.deleteAccountWarning}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.bg,
                    color: theme.text,
                  },
                ]}
                placeholder={t.currentPassword}
                placeholderTextColor={theme.secondaryText}
                secureTextEntry
                value={deletePassword}
                onChangeText={setDeletePassword}
              />
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.danger },
                  deleting && { opacity: 0.6 },
                ]}
                disabled={deleting}
                onPress={handleDeleteAccount}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>
                    {t.deleteAccount}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  group: { gap: 8 },
  groupHeader: {
    fontSize: 13,
    fontWeight: "600",
    paddingHorizontal: 4,
  },
  groupCard: {
    borderRadius: 14,
    borderWidth: 0.75,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
    borderBottomWidth: 0.5,
  },
  rowIconWrap: { width: 26, alignItems: "center" },
  rowTextWrap: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: "500" },
  rowSubtitle: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  rowValue: { fontSize: 14, marginRight: 2 },

  // Modals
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
  centerBox: { paddingTop: 64, alignItems: "center" },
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
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  userAvatar: { width: 46, height: 46, borderRadius: 23 },
  userInfo: { flex: 1 },
  userNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  userUsername: { fontSize: 14, fontWeight: "600" },
  userFullName: { fontSize: 13, marginTop: 2 },
  unblockBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cfCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingHorizontal: 18,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeading: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 10,
  },
  langOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
  },
  formSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  formSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 0.5,
  },
  formSheetBody: { padding: 18, gap: 12 },
  input: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 23,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
});
