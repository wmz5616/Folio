import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiFetch } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useTheme } from "@/context/ThemeContext";

export default function CreatePostScreen() {
  const router = useRouter();
  const { theme, t } = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"post" | "story">("post");
  const [assets, setAssets] = useState<Array<{ uri: string; mimeType: string }>>([]);
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "4:5" | "16:9">("1:1");
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.permissionTitle, t.libraryPermissionRequired);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: mode === "post",
      selectionLimit: mode === "post" ? 10 : 1,
      allowsEditing: mode === "story",
      aspect: aspectRatio === "4:5" ? [4, 5] : aspectRatio === "16:9" ? [16, 9] : [1, 1],
      quality: 0.88,
    });
    if (!result.canceled && result.assets.length > 0) {
      setAssets(
        result.assets.slice(0, mode === "post" ? 10 : 1).map((a) => ({
          uri: a.uri,
          mimeType: a.mimeType || "image/jpeg",
        }))
      );
    }
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.permissionTitle, t.cameraPermissionRequired);
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.88,
    });
    if (!result.canceled && result.assets[0]) {
      const a = result.assets[0];
      setAssets([{ uri: a.uri, mimeType: a.mimeType || "image/jpeg" }]);
    }
  };

  const handlePublish = async () => {
    if (assets.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const uploadedList = await Promise.all(
        assets.map((a) => uploadMediaNative(a.uri, a.mimeType))
      );
      if (mode === "story") {
        const first = uploadedList[0];
        if (!first?.url) throw new Error(t.uploadFailed);
        const { ok, data } = await apiFetch<{ error?: string }>("/api/stories", {
          method: "POST",
          body: JSON.stringify({
            mediaUrl: first.url,
            mediaType: first.mediaType,
            caption: caption.trim() || undefined,
          }),
        });
        if (!ok) throw new Error(data.error || t.storyPublishFailed);
      } else {
        const { ok, data } = await apiFetch<{ error?: string }>("/api/posts", {
          method: "POST",
          body: JSON.stringify({
            type: uploadedList.length > 1 ? "CAROUSEL" : "POST",
            caption: caption.trim(),
            location: location.trim() || undefined,
            aspectRatio,
            media: uploadedList.map((u) => ({
              mediaUrl: u.url,
              mediaType: u.mediaType,
            })),
          }),
        });
        if (!ok) throw new Error(data.error || t.postPublishFailed);
      }

      setAssets([]);
      setCaption("");
      setLocation("");
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert(t.errorTitle, err instanceof Error && err.message ? err.message : t.uploadFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={[
        styles.container,
        {
          backgroundColor: theme.bg,
          paddingBottom: Math.max(116, insets.bottom + 100),
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.modeRow, { backgroundColor: theme.secondaryBg }]}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "post" && { backgroundColor: theme.bg }]}
          onPress={() => setMode("post")}
        >
          <Text style={[styles.modeText, { color: theme.text }]}>{t.postTab}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "story" && { backgroundColor: theme.bg }]}
          onPress={() => {
            setMode("story");
            setAssets((prev) => prev.slice(0, 1));
          }}
        >
          <Text style={[styles.modeText, { color: theme.text }]}>{t.story}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.pickerBox, { borderColor: theme.border, backgroundColor: theme.secondaryBg }]}
        onPress={pickImage}
      >
        {assets.length > 0 ? (
          <View style={{ width: "100%", height: "100%" }}>
            <Image source={{ uri: assets[0].uri }} style={styles.preview} />
            {assets.length > 1 && (
              <View style={{ position: "absolute", top: 10, right: 10, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>
                  1/{assets.length}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <Text style={[styles.pickerText, { color: theme.primary }]}>{t.pickFromLibrary}</Text>
        )}
      </TouchableOpacity>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.smallBtn, { backgroundColor: theme.secondaryBg }]}
          onPress={pickImage}
        >
          <Text style={[styles.smallBtnText, { color: theme.text }]}>{t.pickFromLibrary}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.smallBtn, { backgroundColor: theme.secondaryBg }]}
          onPress={takePhoto}
        >
          <Text style={[styles.smallBtnText, { color: theme.text }]}>{t.takePhoto}</Text>
        </TouchableOpacity>
      </View>

      {mode === "post" && (
        <View style={styles.ratioRow}>
          {(["1:1", "4:5", "16:9"] as const).map((r) => (
            <TouchableOpacity
              key={r}
              onPress={() => setAspectRatio(r)}
              style={[
                styles.ratioPill,
                {
                  backgroundColor: aspectRatio === r ? theme.primaryButton : theme.secondaryBg,
                },
              ]}
            >
              <Text
                style={{
                  color: aspectRatio === r ? "#fff" : theme.text,
                  fontSize: 13,
                  fontWeight: "600",
                }}
              >
                {r}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <TextInput
        style={[
          styles.input,
          styles.textarea,
          { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
        ]}
        placeholder={t.captionPlaceholder}
        placeholderTextColor={theme.secondaryText}
        multiline
        value={caption}
        onChangeText={setCaption}
      />

      {mode === "post" && (
        <TextInput
          style={[
            styles.input,
            { borderColor: theme.border, backgroundColor: theme.elevated, color: theme.text },
          ]}
          placeholder={t.locationPlaceholder}
          placeholderTextColor={theme.secondaryText}
          value={location}
          onChangeText={setLocation}
        />
      )}

      <TouchableOpacity
        style={[
          styles.publishBtn,
          { backgroundColor: theme.primaryButton },
          (assets.length === 0 || submitting) && styles.disabled,
        ]}
        disabled={assets.length === 0 || submitting}
        onPress={handlePublish}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.publishText}>{t.share}</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 16, paddingBottom: 116, gap: 12 },
  modeRow: { flexDirection: "row", padding: 4, borderRadius: 12 },
  modeBtn: { flex: 1, height: 36, borderRadius: 9, justifyContent: "center", alignItems: "center" },
  modeText: { fontSize: 14, fontWeight: "600" },
  pickerBox: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  preview: { width: "100%", height: "100%" },
  pickerText: { fontSize: 15, fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 10 },
  smallBtn: { flex: 1, height: 40, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  smallBtnText: { fontSize: 13, fontWeight: "600" },
  ratioRow: { flexDirection: "row", gap: 8 },
  ratioPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 15 },
  textarea: { height: 96, paddingTop: 12, textAlignVertical: "top" },
  publishBtn: { height: 46, borderRadius: 23, justifyContent: "center", alignItems: "center", marginTop: 4 },
  publishText: { color: "#ffffff", fontSize: 15, fontWeight: "600" },
  disabled: { opacity: 0.45 },
});
