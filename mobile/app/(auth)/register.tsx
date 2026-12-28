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
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { apiFetch } from "@/lib/api";
import { BackChevronIcon, EyeIcon } from "@/components/InstagramIcons";

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
            {t.createNewAccount}
          </Text>

          <TextInput
            style={inputStyle}
            placeholder={t.email}
            placeholderTextColor={theme.secondaryText}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />

          <View style={styles.codeRow}>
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
                (sendingCode || countdown > 0) && styles.disabled,
              ]}
              activeOpacity={0.75}
              disabled={sendingCode || countdown > 0}
              onPress={handleSendCode}
            >
              <Text style={[styles.codeBtnText, { color: theme.text }]}>
                {sendingCode ? "..." : countdown > 0 ? `${countdown}s` : t.sendCode}
              </Text>
            </TouchableOpacity>
          </View>

          {notice ? (
            <Text style={[styles.notice, { color: theme.primary }]}>{notice}</Text>
          ) : null}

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
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
          />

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
              value={password}
              onChangeText={setPassword}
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
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t.register}</Text>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.backBtn}
          activeOpacity={0.7}
          onPress={() => router.replace("/(auth)/login")}
        >
          <Text style={[styles.backBtnText, { color: theme.primary }]}>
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
  codeRow: {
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
  backBtnText: {
    fontSize: 14.5,
    fontWeight: "600",
    textAlign: "center",
  },
});
