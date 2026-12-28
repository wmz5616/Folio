import React, { useState, useRef } from "react";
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
  Modal,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useTheme } from "@/context/ThemeContext";

type CreateMode = "post" | "story" | "reels";

interface PickedAsset {
  uri: string;
  mimeType: string;
  isVideo: boolean;
}

const STUDIO_BG = "#000000";
const STUDIO_SURFACE = "#141414";
const STUDIO_BORDER = "rgba(255,255,255,0.12)";
const IG_BLUE = "#0095F6";

export default function CreatePostScreen() {
  const router = useRouter();
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();

  const [mode, setMode] = useState<CreateMode>("post");
  const [step, setStep] = useState<"select" | "details">("select");
  const [assets, setAssets] = useState<PickedAsset[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [multiSelect, setMultiSelect] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "4:5" | "16:9">("1:1");
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"back" | "front">("back");
  const [cameraFlash, setCameraFlash] = useState<"off" | "on">("off");
  const [capturing, setCapturing] = useState(false);
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const activeAsset = assets[activeIndex] ?? assets[0] ?? null;
  const tileSize = screenW / 4;

  const pickMedia = async (forceMulti = false) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.permissionTitle, t.libraryPermissionRequired);
      return;
    }
    const allowMulti = mode === "post" && (multiSelect || forceMulti);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mode === "reels" ? ["videos", "images"] : ["images", "videos"],
      allowsMultipleSelection: allowMulti,
      selectionLimit: allowMulti ? 10 : 1,
      allowsEditing: !allowMulti && mode === "story",
      aspect: aspectRatio === "4:5" ? [4, 5] : aspectRatio === "16:9" ? [16, 9] : [1, 1],
      quality: 0.88,
    });
    if (!result.canceled && result.assets.length > 0) {
      const picked: PickedAsset[] = result.assets
        .slice(0, allowMulti ? 10 : 1)
        .map((a) => ({
          uri: a.uri,
          mimeType:
            a.mimeType || (a.type === "video" ? "video/mp4" : "image/jpeg"),
          isVideo: a.type === "video" || (a.mimeType?.startsWith("video/") ?? false),
        }));
      setAssets((prev) => {
        if (allowMulti) {
          const seen = new Set(prev.map((p) => p.uri));
          const merged = [...prev, ...picked.filter((p) => !seen.has(p.uri))].slice(0, 10);
          setActiveIndex(Math.max(0, merged.length - 1));
          return merged;
        }
        setActiveIndex(0);
        return picked;
      });
    }
  };

  const takePhoto = async () => {
    if (mode === "reels") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t.permissionTitle, t.cameraPermissionRequired);
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos", "images"],
        allowsEditing: false,
        quality: 0.88,
      });
      if (!result.canceled && result.assets[0]) {
        const a = result.assets[0];
        setAssets([
          {
            uri: a.uri,
            mimeType: a.mimeType || (a.type === "video" ? "video/mp4" : "image/jpeg"),
            isVideo: a.type === "video" || (a.mimeType?.startsWith("video/") ?? false),
          },
        ]);
        setActiveIndex(0);
      }
      return;
    }

    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert(t.permissionTitle, t.cameraPermissionRequired);
        return;
      }
    }
    setCameraOpen(true);
  };

  const handleCaptureNative = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.88 });
      if (photo?.uri) {
        const nextAsset: PickedAsset = {
          uri: photo.uri,
          mimeType: "image/jpeg",
          isVideo: false,
        };
        setAssets((prev) => {
          if (mode === "post" && multiSelect) {
            const merged = [nextAsset, ...prev].slice(0, 10);
            setActiveIndex(0);
            return merged;
          }
          setActiveIndex(0);
          return [nextAsset];
        });
        setCameraOpen(false);
        if (mode === "story") {
          setStep("details");
        }
      }
    } catch {
      Alert.alert(t.errorTitle, t.cameraPermissionRequired);
    } finally {
      setCapturing(false);
    }
  };

  const handleClose = () => {
    if (step === "details") {
      setStep("select");
      return;
    }
    router.replace("/(tabs)");
  };

  const handleModeSwitch = (nextMode: CreateMode) => {
    setMode(nextMode);
    if (nextMode !== "post") {
      setMultiSelect(false);
      setAssets((prev) => prev.slice(0, 1));
      setActiveIndex(0);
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
        const postType =
          mode === "reels"
            ? "REEL"
            : uploadedList.length > 1
              ? "CAROUSEL"
              : "POST";
        const { ok, data } = await apiFetch<{ error?: string }>("/api/posts", {
          method: "POST",
          body: JSON.stringify({
            type: postType,
            caption: caption.trim(),
            location: location.trim() || undefined,
            aspectRatio: mode === "reels" ? "9:16" : aspectRatio,
            media: uploadedList.map((u) => ({
              mediaUrl: u.url,
              mediaType: u.mediaType,
            })),
          }),
        });
        if (!ok) throw new Error(data.error || t.postPublishFailed);
      }

      setAssets([]);
      setActiveIndex(0);
      setCaption("");
      setLocation("");
      setStep("select");
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert(
        t.errorTitle,
        err instanceof Error && err.message ? err.message : t.uploadFailed
      );
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle =
    mode === "story" ? t.story : mode === "reels" ? t.reels : t.newPost;

  if (step === "details") {
    return (
      <View style={styles.screen}>
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.iconBtn} onPress={handleClose}>
            <Ionicons name="arrow-back" size={26} color="#ffffff" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>{headerTitle}</Text>
          <TouchableOpacity
            disabled={assets.length === 0 || submitting}
            onPress={handlePublish}
            style={styles.nextBtn}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={IG_BLUE} />
            ) : (
              <Text style={styles.nextBtnText}>{t.share}</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.detailsBody,
            { paddingBottom: Math.max(40, insets.bottom + 24) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.detailsPreviewRow}>
            {activeAsset ? (
              <Image
                source={{ uri: activeAsset.uri }}
                style={styles.detailsThumb}
              />
            ) : null}
            <TextInput
              style={styles.captionInput}
              placeholder={t.captionPlaceholder}
              placeholderTextColor="rgba(255,255,255,0.45)"
              multiline
              value={caption}
              onChangeText={setCaption}
            />
          </View>

          {mode !== "story" && (
            <TextInput
              style={styles.locationInput}
              placeholder={t.locationPlaceholder}
              placeholderTextColor="rgba(255,255,255,0.45)"
              value={location}
              onChangeText={setLocation}
            />
          )}

          {mode === "post" && (
            <View style={styles.ratioRow}>
              {(["1:1", "4:5", "16:9"] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setAspectRatio(r)}
                  style={[
                    styles.ratioPill,
                    aspectRatio === r && styles.ratioPillActive,
                  ]}
                >
                  <Text style={styles.ratioText}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.publishBtn,
              (assets.length === 0 || submitting) && styles.disabled,
            ]}
            disabled={assets.length === 0 || submitting}
            onPress={handlePublish}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.publishBtnText}>{t.share}</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Dark Android Instagram Create Studio Header */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.iconBtn} onPress={handleClose}>
          <Ionicons name="close" size={28} color="#ffffff" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{headerTitle}</Text>
        <TouchableOpacity
          disabled={assets.length === 0}
          onPress={() => setStep("details")}
          style={styles.nextBtn}
        >
          <Text
            style={[
              styles.nextBtnText,
              assets.length === 0 && styles.nextBtnDisabled,
            ]}
          >
            {t.next}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(96, insets.bottom + 80) }}
      >
        {/* Native Live Camera Modal */}
        <Modal
          visible={cameraOpen}
          animationType="slide"
          onRequestClose={() => setCameraOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: "#000000" }}>
            <CameraView
              ref={cameraRef}
              style={{ flex: 1 }}
              facing={cameraFacing}
              flash={cameraFlash}
            />
            <View
              style={{
                position: "absolute",
                top: insets.top + 12,
                left: 16,
                right: 16,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <TouchableOpacity
                onPress={() => setCameraOpen(false)}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: "rgba(0,0,0,0.45)",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons name="close" size={24} color="#ffffff" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setCameraFlash((f) => (f === "off" ? "on" : "off"))}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: "rgba(0,0,0,0.45)",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons
                  name={cameraFlash === "on" ? "flash" : "flash-off"}
                  size={22}
                  color={cameraFlash === "on" ? "#ffd60a" : "#ffffff"}
                />
              </TouchableOpacity>
            </View>

            <View
              style={{
                position: "absolute",
                bottom: Math.max(32, insets.bottom + 24),
                left: 24,
                right: 24,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  setCameraOpen(false);
                  void pickMedia();
                }}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: "rgba(255,255,255,0.8)",
                  backgroundColor: "rgba(0,0,0,0.45)",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons name="images-outline" size={22} color="#ffffff" />
              </TouchableOpacity>

              <TouchableOpacity
                disabled={capturing}
                onPress={handleCaptureNative}
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: 39,
                  borderWidth: 4,
                  borderColor: "#ffffff",
                  padding: 5,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: 34,
                    backgroundColor: "#ffffff",
                    opacity: capturing ? 0.5 : 1,
                  }}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  setCameraFacing((f) => (f === "back" ? "front" : "back"))
                }
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: "rgba(0,0,0,0.45)",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons name="camera-reverse-outline" size={24} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Upper Square Preview with 3x3 Grid Lines */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => pickMedia(false)}
          style={[styles.previewBox, { width: screenW, height: screenW }]}
        >
          {activeAsset ? (
            <Image
              source={{ uri: activeAsset.uri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.emptyPreview}>
              <Ionicons name="images-outline" size={44} color="rgba(255,255,255,0.4)" />
              <Text style={styles.emptyPreviewText}>{t.tapToAddMedia}</Text>
            </View>
          )}

          {/* 3x3 Composition Grid Overlay */}
          <View pointerEvents="none" style={styles.gridOverlay}>
            <View style={[styles.gridLineV, { left: "33.33%" }]} />
            <View style={[styles.gridLineV, { left: "66.66%" }]} />
            <View style={[styles.gridLineH, { top: "33.33%" }]} />
            <View style={[styles.gridLineH, { top: "66.66%" }]} />
          </View>

          {activeAsset?.isVideo && (
            <View style={styles.videoBadge}>
              <Ionicons name="videocam" size={14} color="#ffffff" />
            </View>
          )}

          {assets.length > 1 && (
            <View style={styles.counterBadge}>
              <Text style={styles.counterText}>
                {activeIndex + 1}/{assets.length}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Toolbar: Recents v + Select */}
        <View style={styles.toolbar}>
          <TouchableOpacity
            style={styles.recentsBtn}
            onPress={() => pickMedia(false)}
          >
            <Text style={styles.recentsText}>{t.recents}</Text>
            <Ionicons name="chevron-down" size={18} color="#ffffff" />
          </TouchableOpacity>

          <View style={styles.toolbarRight}>
            <TouchableOpacity
              style={[
                styles.selectPill,
                multiSelect && styles.selectPillActive,
              ]}
              onPress={() => {
                if (mode !== "post") {
                  pickMedia(false);
                  return;
                }
                const next = !multiSelect;
                setMultiSelect(next);
                if (next) {
                  pickMedia(true);
                }
              }}
            >
              <Ionicons
                name="copy-outline"
                size={15}
                color="#ffffff"
              />
              <Text style={styles.selectPillText}>{t.select}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cameraCircleBtn} onPress={takePhoto}>
              <Ionicons name="camera-outline" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* 4-Column Media Grid: Dark Camera Tile First + Picked Photos/Videos */}
        <View style={styles.grid}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={takePhoto}
            style={[
              styles.cameraTile,
              { width: tileSize, height: tileSize },
            ]}
          >
            <Ionicons name="camera-outline" size={30} color="#ffffff" />
          </TouchableOpacity>

          {assets.map((item, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <TouchableOpacity
                key={`${item.uri}-${idx}`}
                activeOpacity={0.85}
                onPress={() => setActiveIndex(idx)}
                style={[styles.mediaTile, { width: tileSize, height: tileSize }]}
              >
                <Image source={{ uri: item.uri }} style={styles.tileImage} />
                {isSelected && <View style={styles.tileSelectedOverlay} />}
                {item.isVideo && (
                  <View style={styles.tileVideoBadge}>
                    <Ionicons name="videocam" size={12} color="#ffffff" />
                  </View>
                )}
                <View
                  style={[
                    styles.tileIndexBadge,
                    isSelected && styles.tileIndexBadgeActive,
                  ]}
                >
                  <Text style={styles.tileIndexText}>{idx + 1}</Text>
                </View>
              </TouchableOpacity>
            );
          })}

          {assets.length < 7 && (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => pickMedia(multiSelect)}
              style={[
                styles.addMoreTile,
                { width: tileSize, height: tileSize },
              ]}
            >
              <Ionicons name="add" size={28} color="rgba(255,255,255,0.65)" />
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Floating Bottom Dark Pill Switcher: 帖子 / 快拍 / REELS */}
      <View
        pointerEvents="box-none"
        style={[
          styles.modeSwitcherWrap,
          { bottom: Math.max(16, insets.bottom + 12) },
        ]}
      >
        <View style={styles.modePill}>
          {(
            [
              { key: "post", label: t.postTab },
              { key: "story", label: t.story },
              { key: "reels", label: "REELS" },
            ] as const
          ).map((item) => {
            const active = mode === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.8}
                onPress={() => handleModeSwitch(item.key)}
                style={[styles.modePillBtn, active && styles.modePillBtnActive]}
              >
                <Text
                  style={[
                    styles.modePillText,
                    active && styles.modePillTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: STUDIO_BG,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: STUDIO_BG,
  },
  iconBtn: {
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
  },
  topTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
  },
  nextBtn: {
    minWidth: 48,
    height: 36,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  nextBtnText: {
    color: IG_BLUE,
    fontSize: 16,
    fontWeight: "700",
  },
  nextBtnDisabled: {
    opacity: 0.4,
  },
  previewBox: {
    backgroundColor: STUDIO_SURFACE,
    position: "relative",
    overflow: "hidden",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  emptyPreview: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  emptyPreviewText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 14,
    textAlign: "center",
  },
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  gridLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  gridLineH: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  videoBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    alignItems: "center",
  },
  counterBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    backgroundColor: "rgba(0,0,0,0.72)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  counterText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: STUDIO_BG,
  },
  recentsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  recentsText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  toolbarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  selectPillActive: {
    backgroundColor: IG_BLUE,
  },
  selectPillText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  cameraCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cameraTile: {
    backgroundColor: "#1a1a1a",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 0.5,
    borderColor: STUDIO_BG,
  },
  mediaTile: {
    position: "relative",
    borderWidth: 0.5,
    borderColor: STUDIO_BG,
    overflow: "hidden",
  },
  tileImage: {
    width: "100%",
    height: "100%",
  },
  tileSelectedOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  tileVideoBadge: {
    position: "absolute",
    bottom: 6,
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    alignItems: "center",
  },
  tileIndexBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
  },
  tileIndexBadgeActive: {
    backgroundColor: IG_BLUE,
    borderColor: IG_BLUE,
  },
  tileIndexText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  addMoreTile: {
    backgroundColor: "#111111",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 0.5,
    borderColor: STUDIO_BG,
  },
  modeSwitcherWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  modePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(28, 28, 30, 0.94)",
    borderRadius: 24,
    padding: 4,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.14)",
  },
  modePillBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  modePillBtnActive: {
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  modePillText: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  modePillTextActive: {
    color: "#ffffff",
  },
  detailsBody: {
    padding: 16,
    gap: 14,
  },
  detailsPreviewRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    borderBottomWidth: 0.5,
    borderBottomColor: STUDIO_BORDER,
    paddingBottom: 14,
  },
  detailsThumb: {
    width: 72,
    height: 72,
    borderRadius: 8,
    backgroundColor: STUDIO_SURFACE,
  },
  captionInput: {
    flex: 1,
    minHeight: 72,
    color: "#ffffff",
    fontSize: 15,
    textAlignVertical: "top",
  },
  locationInput: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: STUDIO_BORDER,
    backgroundColor: STUDIO_SURFACE,
    color: "#ffffff",
    paddingHorizontal: 14,
    fontSize: 15,
  },
  ratioRow: {
    flexDirection: "row",
    gap: 8,
  },
  ratioPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: STUDIO_SURFACE,
  },
  ratioPillActive: {
    backgroundColor: IG_BLUE,
  },
  ratioText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  publishBtn: {
    height: 46,
    borderRadius: 23,
    backgroundColor: IG_BLUE,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  publishBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.45,
  },
});
