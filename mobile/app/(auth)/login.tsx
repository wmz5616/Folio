import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";
import {
  InstagramLogoIcon,
  EyeIcon,
  ChevronDownIcon,
} from "@/components/InstagramIcons";

const LANGUAGE_OPTIONS: Array<{ code: MobileLocale; label: string }> = [
  { code: "zh-CN", label: "简体中文" },
  { code: "zh-TW", label: "繁體中文" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
];

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const { theme, t, locale, setLocale } = useTheme();
  const insets = useSafeAreaInsets();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const currentLangLabel =
    LANGUAGE_OPTIONS.find((item) => item.code === locale)?.label ?? "简体中文";

  const inputBg = theme.mode === "dark" ? theme.elevated : "#fafafa";

  const handleSubmit = async () => {
    if (!identifier.trim() || !password) {
      setError(t.fillAllFields);
      return;
    }
    setError("");
    setSubmitting(true);
    const res = await login(identifier.trim(), password, locale);
    if (!res.ok) setError(res.error || t.loginFailed);
    setSubmitting(false);
  };

  const handleSelectLanguage = async (nextLocale: MobileLocale) => {
    setLangModalVisible(false);
    await setLocale(nextLocale);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom + 16, 24),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Centered 5-Language Selector */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.langTrigger}
            activeOpacity={0.7}
            onPress={() => setLangModalVisible(true)}
            hitSlop={10}
          >
            <Text style={[styles.langTriggerText, { color: theme.secondaryText }]}>
              {currentLangLabel}
            </Text>
            <ChevronDownIcon size={14} color={theme.secondaryText} />
          </TouchableOpacity>
        </View>

        {/* Center Area: Official Gradient Logo + Form */}
        <View style={styles.centerSection}>
          <View style={styles.logoWrap}>
            <InstagramLogoIcon size={68} />
          </View>

          <View style={styles.form}>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  backgroundColor: inputBg,
                  color: theme.text,
                },
              ]}
              placeholder={t.usernameOrEmail}
              placeholderTextColor={theme.secondaryText}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              value={identifier}
              onChangeText={setIdentifier}
            />

            <View
              style={[
                styles.passwordWrap,
                {
                  borderColor: theme.border,
                  backgroundColor: inputBg,
                },
              ]}
            >
              <TextInput
                style={[styles.passwordInput, { color: theme.text }]}
                placeholder={t.password}
                placeholderTextColor={theme.secondaryText}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={handleSubmit}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowPassword((prev) => !prev)}
                activeOpacity={0.7}
                hitSlop={8}
              >
                <EyeIcon
                  size={20}
                  color={theme.secondaryText}
                  off={!showPassword}
                />
              </TouchableOpacity>
            </View>

            {error ? (
              <Text style={[styles.error, { color: theme.danger }]}>{error}</Text>
            ) : null}

            <TouchableOpacity
              style={[
                styles.primaryBtn,
                submitting && styles.disabledBtn,
              ]}
              activeOpacity={0.85}
              disabled={submitting}
              onPress={handleSubmit}
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.primaryBtnText}>{t.login}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotBtn}
              activeOpacity={0.7}
              onPress={() => router.push("/(auth)/forgot-password")}
            >
              <Text style={[styles.forgotText, { color: theme.text }]}>
                {t.forgotPassword}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Bottom Pinned Outline CTA + Meta Footer */}
        <View style={styles.bottomSection}>
          <TouchableOpacity
            style={[
              styles.outlineBtn,
              { borderColor: theme.primary },
            ]}
            activeOpacity={0.75}
            onPress={() => router.push("/(auth)/register")}
          >
            <Text style={[styles.outlineBtnText, { color: theme.primary }]}>
              {t.createNewAccount}
            </Text>
          </TouchableOpacity>

          <Text style={[styles.metaFooter, { color: theme.secondaryText }]}>
            Meta
          </Text>
        </View>
      </ScrollView>

      {/* Sleek Language Picker Modal */}
      <Modal
        visible={langModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLangModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setLangModalVisible(false)}
        >
          <Pressable
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
              },
            ]}
            onPress={() => {}}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: theme.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                {t.language}
              </Text>
            </View>

            {LANGUAGE_OPTIONS.map((item, idx) => {
              const selected = item.code === locale;
              const isLast = idx === LANGUAGE_OPTIONS.length - 1;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[
                    styles.modalRow,
                    !isLast && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.border,
                    },
                  ]}
                  activeOpacity={0.7}
                  onPress={() => handleSelectLanguage(item.code)}
                >
                  <Text
                    style={[
                      styles.modalRowLabel,
                      {
                        color: selected ? theme.primary : theme.text,
                        fontWeight: selected ? "600" : "400",
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                  <View
                    style={[
                      styles.radioOuter,
                      {
                        borderColor: selected ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    {selected ? (
                      <View
                        style={[
                          styles.radioInner,
                          { backgroundColor: theme.primary },
                        ]}
                      />
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
  topBar: {
    alignItems: "center",
    paddingVertical: 8,
  },
  langTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  langTriggerText: {
    fontSize: 13.5,
    fontWeight: "500",
  },
  centerSection: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: 24,
  },
  logoWrap: {
    alignItems: "center",
    marginBottom: 44,
  },
  form: {
    gap: 12,
  },
  input: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  passwordWrap: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 12,
  },
  passwordInput: {
    flex: 1,
    height: "100%",
    fontSize: 15,
  },
  eyeBtn: {
    padding: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  error: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 2,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: "#0064E0",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 15.5,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  forgotBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
  },
  forgotText: {
    fontSize: 14,
    fontWeight: "500",
  },
  bottomSection: {
    gap: 18,
    paddingTop: 12,
  },
  outlineBtn: {
    width: "100%",
    height: 46,
    borderRadius: 23,
    borderWidth: 1.2,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: {
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
  metaFooter: {
    fontSize: 13.5,
    fontWeight: "600",
    textAlign: "center",
    letterSpacing: 0.6,
    opacity: 0.78,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  modalSheet: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  modalHeader: {
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  modalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 15,
    paddingHorizontal: 20,
  },
  modalRowLabel: {
    fontSize: 15,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.8,
    justifyContent: "center",
    alignItems: "center",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
