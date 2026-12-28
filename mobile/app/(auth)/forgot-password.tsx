import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiFetch } from "@/lib/api";
import { useTheme } from "@/context/ThemeContext";
import { BackChevronIcon, EyeIcon } from "@/components/InstagramIcons";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();

  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    if (!identifier.trim()) {
      setError(t.fillAllFields);
      return;
    }
    setError("");
    setNotice("");
    setSending(true);
    const { ok, data } = await apiFetch<{ maskedEmail?: string; error?: string }>(
      "/api/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ identifier: identifier.trim(), locale }),
      }
    );
    setSending(false);
    if (!ok) {
      setError(data.error || t.actionFailed);
      return;
    }
    setNotice(data.maskedEmail ? `${t.codeSent} → ${data.maskedEmail}` : t.codeSent);
    setCountdown(60);
  };

  const handleReset = async () => {
    if (!identifier.trim() || !code.trim() || !newPassword) {
      setError(t.fillAllFields);
      return;
    }
    if (newPassword.length < 6) {
      setError(t.passwordTooShort);
      return;
    }
    setError("");
    setSubmitting(true);
    const { ok, data } = await apiFetch<{ error?: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        identifier: identifier.trim(),
        code: code.trim(),
        newPassword,
        locale,
      }),
    });
    setSubmitting(false);
    if (!ok) {
      setError(data.error || t.actionFailed);
      return;
    }
    Alert.alert(t.successTitle, t.passwordResetSuccess, [
      { text: t.confirm, onPress: () => router.replace("/(auth)/login") },
    ]);
  };

  const inputBg = theme.mode === "dark" ? theme.elevated : "#fafafa";
  const inputStyle = [
    styles.input,
    { borderColor: theme.border, backgroundColor: inputBg, color: theme.text },
  ];

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Top Header with Back Button */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={styles.headerBackBtn}
          onPress={() => router.back()}
          activeOpacity={0.7}
          hitSlop={10}
        >
          <BackChevronIcon size={24} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.container,
          {
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.formSection}>
          <Text style={[styles.title, { color: theme.text }]}>
            {t.resetPassword}
          </Text>

          <TextInput
            style={inputStyle}
            placeholder={t.usernameOrEmail}
            placeholderTextColor={theme.secondaryText}
            autoCapitalize="none"
            autoCorrect={false}
            value={identifier}
            onChangeText={setIdentifier}
          />

          <View style={styles.row}>
            <TextInput
              style={[...inputStyle, styles.codeInput]}
              placeholder={t.verificationCode}
              placeholderTextColor={theme.secondaryText}
              keyboardType="number-pad"
              maxLength={6}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            />
            <TouchableOpacity
              style={[
                styles.codeBtn,
                {
                  backgroundColor: theme.secondaryBg,
                  borderColor: theme.border,
                },
                (sending || countdown > 0) && styles.disabled,
              ]}
              activeOpacity={0.75}
              disabled={sending || countdown > 0}
              onPress={handleSendCode}
            >
              <Text style={[styles.codeBtnText, { color: theme.text }]}>
                {sending ? "..." : countdown > 0 ? `${countdown}s` : t.sendCode}
              </Text>
            </TouchableOpacity>
          </View>

          {notice ? (
            <Text style={[styles.notice, { color: theme.primary }]}>{notice}</Text>
          ) : null}

          <View
            style={[
              styles.passwordWrap,
              { borderColor: theme.border, backgroundColor: inputBg },
            ]}
          >
            <TextInput
              style={[styles.passwordInput, { color: theme.text }]}
              placeholder={t.newPassword}
              placeholderTextColor={theme.secondaryText}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              value={newPassword}
              onChangeText={setNewPassword}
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
              { backgroundColor: theme.primaryButton },
              submitting && styles.disabled,
            ]}
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleReset}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t.resetPassword}</Text>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.backBtn}
          activeOpacity={0.7}
          onPress={() => router.back()}
        >
          <Text style={[styles.backText, { color: theme.primary }]}>
            {t.backToLogin}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  headerBackBtn: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 20,
  },
  container: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  formSection: {
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 12,
  },
  input: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  codeInput: {
    flex: 1,
  },
  codeBtn: {
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  codeBtnText: {
    fontSize: 13.5,
    fontWeight: "600",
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
  notice: {
    fontSize: 12.5,
    paddingHorizontal: 4,
  },
  error: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 2,
  },
  primaryBtn: {
    width: "100%",
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 15.5,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.55,
  },
  backBtn: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    marginTop: 20,
  },
  backText: {
    fontSize: 14.5,
    fontWeight: "600",
    textAlign: "center",
  },
});
