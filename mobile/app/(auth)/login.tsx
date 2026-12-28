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
} from "react-native";
import { Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

export default function LoginScreen() {
  const { login } = useAuth();
  const { theme, t, locale } = useTheme();
  const insets = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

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

  return (
    <KeyboardAvoidingView
      style={[
        styles.container,
        {
          backgroundColor: theme.bg,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
        },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.card}>
        <Text style={[styles.brand, { color: theme.text }]}>Instagram</Text>

        <TextInput
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text }]}
          placeholder={t.usernameOrEmail}
          placeholderTextColor={theme.secondaryText}
          autoCapitalize="none"
          value={identifier}
          onChangeText={setIdentifier}
        />
        <TextInput
          style={[styles.input, { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text }]}
          placeholder={t.password}
          placeholderTextColor={theme.secondaryText}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primaryButton }, submitting && styles.disabledBtn]}
          disabled={submitting}
          onPress={handleSubmit}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>{t.login}</Text>
          )}
        </TouchableOpacity>

        <Link href="/(auth)/forgot-password" asChild>
          <TouchableOpacity style={styles.forgotBtn}>
            <Text style={[styles.forgotText, { color: theme.text }]}>{t.forgotPassword}</Text>
          </TouchableOpacity>
        </Link>

        <Link href="/(auth)/register" asChild>
          <TouchableOpacity style={[styles.outlineBtn, { borderColor: theme.primary }]}>
            <Text style={[styles.outlineBtnText, { color: theme.primary }]}>
              {t.createNewAccount}
            </Text>
          </TouchableOpacity>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
  card: { gap: 12 },
  brand: { fontSize: 38, fontWeight: "700", textAlign: "center", marginBottom: 28, letterSpacing: -0.5 },
  input: { height: 52, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, fontSize: 15 },
  error: { fontSize: 13, textAlign: "center" },
  primaryBtn: { height: 46, borderRadius: 23, justifyContent: "center", alignItems: "center", marginTop: 6 },
  disabledBtn: { opacity: 0.55 },
  primaryBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "600" },
  forgotBtn: { alignItems: "center", paddingVertical: 8 },
  forgotText: { fontSize: 14, fontWeight: "500" },
  outlineBtn: { height: 46, borderRadius: 23, borderWidth: 1, justifyContent: "center", alignItems: "center", marginTop: 14 },
  outlineBtnText: { fontSize: 15, fontWeight: "600" },
});
