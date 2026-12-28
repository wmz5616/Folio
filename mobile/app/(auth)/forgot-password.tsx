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

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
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

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.bg }}
        contentContainerStyle={[
          styles.container,
          {
            backgroundColor: theme.bg,
            paddingTop: Math.max(40, insets.top + 20),
            paddingBottom: Math.max(40, insets.bottom + 20),
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
      <Text style={[styles.title, { color: theme.text }]}>{t.resetPassword}</Text>

      <TextInput
        style={[styles.input, { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text }]}
        placeholder={t.usernameOrEmail}
        placeholderTextColor={theme.secondaryText}
        autoCapitalize="none"
        value={identifier}
        onChangeText={setIdentifier}
      />

      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 1, borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text }]}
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
            { backgroundColor: theme.secondaryBg },
            (sending || countdown > 0) && styles.disabled,
          ]}
          disabled={sending || countdown > 0}
          onPress={handleSendCode}
        >
          <Text style={[styles.codeBtnText, { color: theme.text }]}>
            {sending ? "..." : countdown > 0 ? `${countdown}s` : t.sendCode}
          </Text>
        </TouchableOpacity>
      </View>

      {notice ? <Text style={[styles.notice, { color: theme.primary }]}>{notice}</Text> : null}

      <TextInput
        style={[styles.input, { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text }]}
        placeholder={t.newPassword}
        placeholderTextColor={theme.secondaryText}
        secureTextEntry
        value={newPassword}
        onChangeText={setNewPassword}
      />

      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

      <TouchableOpacity
        style={[
          styles.primaryBtn,
          { backgroundColor: theme.primaryButton },
          submitting && styles.disabled,
        ]}
        disabled={submitting}
        onPress={handleReset}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.primaryBtnText}>{t.resetPassword}</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
        <Text style={[styles.backText, { color: theme.primary }]}>{t.backToLogin}</Text>
      </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, gap: 12 },
  title: { fontSize: 22, fontWeight: "700", textAlign: "center", marginBottom: 14 },
  input: { height: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 15 },
  row: { flexDirection: "row", gap: 8 },
  codeBtn: { height: 50, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  codeBtnText: { fontSize: 13, fontWeight: "600" },
  notice: { fontSize: 12 },
  error: { fontSize: 13, textAlign: "center" },
  primaryBtn: { height: 46, borderRadius: 23, justifyContent: "center", alignItems: "center", marginTop: 6 },
  primaryBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  disabled: { opacity: 0.5 },
  backBtn: { alignItems: "center", marginTop: 12 },
  backText: { fontSize: 14, fontWeight: "600" },
});
