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
} from "react-native";
import { Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { apiFetch } from "@/lib/api";

export default function RegisterScreen() {
  const { register } = useAuth();
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    if (!email.trim()) {
      setError(t.enterEmailFirst);
      return;
    }
    setError("");
    setNotice("");
    setSendingCode(true);
    const { ok, data } = await apiFetch<{ error?: string }>("/api/auth/send-code", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), locale }),
    });
    setSendingCode(false);
    if (!ok) {
      setError(data.error || t.actionFailed);
      return;
    }
    setNotice(t.codeSent);
    setCountdown(60);
  };

  const handleSubmit = async () => {
    if (!email.trim() || !code.trim() || !fullName.trim() || !username.trim() || !password) {
      setError(t.fillAllFields);
      return;
    }
    if (password.length < 6) {
      setError(t.passwordTooShort);
      return;
    }
    setError("");
    setSubmitting(true);
    const res = await register({
      email: email.trim(),
      code: code.trim(),
      fullName: fullName.trim(),
      username: username.trim(),
      password,
      locale,
    });
    if (!res.ok) setError(res.error || t.registerFailed);
    setSubmitting(false);
  };

  const inputStyle = [
    styles.input,
    { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
  ];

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
      <Text style={[styles.title, { color: theme.text }]}>{t.createNewAccount}</Text>

      <TextInput
        style={inputStyle}
        placeholder={t.email}
        placeholderTextColor={theme.secondaryText}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />

      <View style={styles.codeRow}>
        <TextInput
          style={[...inputStyle, { flex: 1 }]}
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
            (sendingCode || countdown > 0) && styles.disabled,
          ]}
          disabled={sendingCode || countdown > 0}
          onPress={handleSendCode}
        >
          <Text style={[styles.codeBtnText, { color: theme.text }]}>
            {sendingCode ? "..." : countdown > 0 ? `${countdown}s` : t.sendCode}
          </Text>
        </TouchableOpacity>
      </View>

      {notice ? <Text style={[styles.notice, { color: theme.primary }]}>{notice}</Text> : null}

      <TextInput
        style={inputStyle}
        placeholder={t.fullName}
        placeholderTextColor={theme.secondaryText}
        value={fullName}
        onChangeText={setFullName}
      />
      <TextInput
        style={inputStyle}
        placeholder={t.username}
        placeholderTextColor={theme.secondaryText}
        autoCapitalize="none"
        value={username}
        onChangeText={setUsername}
      />
      <TextInput
        style={inputStyle}
        placeholder={t.newPassword}
        placeholderTextColor={theme.secondaryText}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

      <TouchableOpacity
        style={[
          styles.primaryBtn,
          { backgroundColor: theme.primaryButton },
          submitting && styles.disabled,
        ]}
        disabled={submitting}
        onPress={handleSubmit}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.primaryBtnText}>{t.register}</Text>
        )}
      </TouchableOpacity>

      <Link href="/(auth)/login" asChild>
        <TouchableOpacity style={styles.backBtn}>
          <Text style={[styles.backBtnText, { color: theme.primary }]}>{t.backToLogin}</Text>
        </TouchableOpacity>
      </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 40,
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: "700", textAlign: "center", marginBottom: 16 },
  input: { height: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 15 },
  codeRow: { flexDirection: "row", gap: 8 },
  codeBtn: { height: 50, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  codeBtnText: { fontSize: 13, fontWeight: "600" },
  notice: { fontSize: 12 },
  error: { fontSize: 13, textAlign: "center" },
  primaryBtn: { height: 46, borderRadius: 23, justifyContent: "center", alignItems: "center", marginTop: 6 },
  primaryBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "600" },
  disabled: { opacity: 0.5 },
  backBtn: { alignItems: "center", marginTop: 14 },
  backBtnText: { fontSize: 14, fontWeight: "600" },
});
