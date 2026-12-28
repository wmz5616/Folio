import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  ScrollView,
  StyleSheet,
  Alert,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiFetch } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { MOBILE_LOCALE_LIST } from "@/lib/i18n";

export default function SettingsScreen() {
  const { user, refreshMe, logout } = useAuth();
  const { theme, toggleTheme, locale, setLocale, t } = useTheme();
  const insets = useSafeAreaInsets();

  const [bio, setBio] = useState(user?.bio || "");
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [saving, setSaving] = useState(false);

  const handleChangeAvatar = async () => {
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
    try {
      const a = res.assets[0];
      const uploaded = await uploadMediaNative(a.uri, a.mimeType || "image/jpeg");
      const { ok, data } = await apiFetch<{ error?: string }>("/api/users/profile", {
        method: "PATCH",
        body: JSON.stringify({ avatarUrl: uploaded.url }),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      await refreshMe();
      Alert.alert(t.successTitle, t.avatarUpdated);
    } catch {
      Alert.alert(t.errorTitle, t.uploadFailed);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const { ok, data } = await apiFetch<{ error?: string }>("/api/users/profile", {
        method: "PATCH",
        body: JSON.stringify({ bio, isPrivate }),
      });
      if (!ok) {
        Alert.alert(t.errorTitle, data.error || t.actionFailed);
        return;
      }
      await refreshMe();
      Alert.alert(t.successTitle, t.profileUpdated);
    } finally {
      setSaving(false);
    }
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
    Alert.alert(t.successTitle, t.passwordChanged);
  };

  const handleDeleteAccount = () => {
    if (!deletePassword) {
      Alert.alert(t.deleteAccount, t.currentPassword);
      return;
    }
    Alert.alert(t.deleteAccount, t.deleteAccountConfirm, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.confirm,
        style: "destructive",
        onPress: async () => {
          const { ok, data } = await apiFetch<{ error?: string }>("/api/auth/delete-account", {
            method: "POST",
            body: JSON.stringify({ password: deletePassword, locale }),
          });
          if (!ok) {
            Alert.alert(t.errorTitle, data.error || t.actionFailed);
            return;
          }
          await logout();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.bg }]}
      contentContainerStyle={{
        padding: 16,
        gap: 18,
        paddingBottom: Math.max(40, insets.bottom + 24),
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: t.settings }} />

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.editProfile}</Text>
        <TouchableOpacity
          style={[styles.secondaryBtn, { backgroundColor: theme.secondaryBg }]}
          onPress={handleChangeAvatar}
        >
          <Text style={{ color: theme.primary, fontWeight: "600" }}>{t.changePhoto}</Text>
        </TouchableOpacity>
        <TextInput
          style={[
            styles.input,
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
          ]}
          placeholder={t.bio}
          placeholderTextColor={theme.secondaryText}
          value={bio}
          onChangeText={setBio}
        />
        <View style={styles.switchRow}>
          <Text style={{ color: theme.text, fontSize: 15 }}>{t.privateAccount}</Text>
          <Switch
            value={isPrivate}
            onValueChange={setIsPrivate}
            trackColor={{ false: theme.border, true: theme.primary }}
            thumbColor="#ffffff"
          />
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primaryButton }, saving && { opacity: 0.55 }]}
          disabled={saving}
          onPress={saveProfile}
        >
          <Text style={{ color: "#fff", fontWeight: "600" }}>{t.saveChanges}</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.section, styles.divider, { borderTopColor: theme.border }]}>
        <View style={styles.switchRow}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{t.darkMode}</Text>
          <Switch
            value={theme.mode === "dark"}
            onValueChange={toggleTheme}
            trackColor={{ false: theme.border, true: theme.primary }}
            thumbColor="#ffffff"
          />
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 6 }]}>{t.language}</Text>
        <View style={styles.langRow}>
          {MOBILE_LOCALE_LIST.map((item) => (
            <TouchableOpacity
              key={item.code}
              onPress={() => setLocale(item.code)}
              style={[
                styles.langPill,
                {
                  backgroundColor:
                    locale === item.code ? theme.primaryButton : theme.secondaryBg,
                },
              ]}
            >
              <Text style={{ color: locale === item.code ? "#fff" : theme.text, fontSize: 13 }}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={[styles.section, styles.divider, { borderTopColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.changePassword}</Text>
        <TextInput
          style={[
            styles.input,
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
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
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
          ]}
          placeholder={t.newPassword}
          placeholderTextColor={theme.secondaryText}
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
        />
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primaryButton }]}
          onPress={handleChangePassword}
        >
          <Text style={{ color: "#fff", fontWeight: "600" }}>{t.changePassword}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.dangerBtn, { borderColor: theme.danger }]}
        onPress={logout}
      >
        <Text style={{ color: theme.danger, fontWeight: "700", fontSize: 15 }}>{t.logout}</Text>
      </TouchableOpacity>

      <View style={[styles.section, styles.divider, { borderTopColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.danger }]}>{t.deleteAccount}</Text>
        <TextInput
          style={[
            styles.input,
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
          ]}
          placeholder={t.currentPassword}
          placeholderTextColor={theme.secondaryText}
          secureTextEntry
          value={deletePassword}
          onChangeText={setDeletePassword}
        />
        <TouchableOpacity
          style={[styles.dangerBtn, { backgroundColor: theme.danger, borderColor: theme.danger }]}
          onPress={handleDeleteAccount}
        >
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{t.deleteAccount}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  section: { gap: 10 },
  divider: { borderTopWidth: 0.5, paddingTop: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  input: { height: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 },
  secondaryBtn: { height: 42, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  primaryBtn: { height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center" },
  langRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  langPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  dangerBtn: { height: 44, borderRadius: 22, borderWidth: 1, justifyContent: "center", alignItems: "center", marginTop: 6 },
});
