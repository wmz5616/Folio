import React, { useState, useRef, useEffect } from "react";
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
import * as MediaLibrary from "expo-media-library";
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "@/lib/api";
import { uploadMediaNative } from "@/lib/upload";
import { useTheme } from "@/context/ThemeContext";
import type { MobileLocale } from "@/lib/i18n";

type CreateMode = "post" | "story" | "reels" | "live";
type LiveAudience = "public" | "practice" | "close_friends";

interface PickedAsset {
  uri: string;
  mimeType: string;
  isVideo: boolean;
  assetId?: string;
}

interface FilterPreset {
  id: string;
  label: string;
  filterCss: string;
  tintOverlay?: string;
}

interface StoryGradientPreset {
  id: string;
  label: string;
  css: string;
  swatchTop: string;
  swatchBottom: string;
}

const STUDIO_BG = "#000000";
const STUDIO_SURFACE = "#141414";
const STUDIO_BORDER = "rgba(255,255,255,0.12)";
const IG_BLUE = "#0095F6";

const FILTER_PRESETS: FilterPreset[] = [
  { id: "normal", label: "Normal", filterCss: "none" },
  {
    id: "clarendon",
    label: "Clarendon",
    filterCss: "contrast(1.2) saturate(1.35)",
    tintOverlay: "rgba(127, 187, 227, 0.14)",
  },
  {
    id: "gingham",
    label: "Gingham",
    filterCss: "brightness(1.05) hue-rotate(350deg)",
    tintOverlay: "rgba(230, 230, 250, 0.16)",
  },
  {
    id: "moon",
    label: "Moon",
    filterCss: "grayscale(1) contrast(1.1) brightness(1.1)",
    tintOverlay: "rgba(160, 160, 160, 0.28)",
  },
  {
    id: "lark",
    label: "Lark",
    filterCss: "contrast(0.9) brightness(1.15) saturate(1.1)",
    tintOverlay: "rgba(242, 242, 242, 0.12)",
  },
  {
    id: "reyes",
    label: "Reyes",
    filterCss: "sepia(0.22) brightness(1.1) contrast(0.85) saturate(0.75)",
    tintOverlay: "rgba(239, 205, 173, 0.2)",
  },
  {
    id: "juno",
    label: "Juno",
    filterCss: "sepia(0.15) contrast(1.15) brightness(1.1) saturate(1.4)",
    tintOverlay: "rgba(255, 220, 160, 0.14)",
  },
  {
    id: "aden",
    label: "Aden",
    filterCss: "hue-rotate(340deg) contrast(0.9) saturate(0.85) brightness(1.2)",
    tintOverlay: "rgba(190, 120, 180, 0.16)",
  },
];

const STORY_GRADIENTS: StoryGradientPreset[] = [
  {
    id: "none",
    label: "None",
    css: "",
    swatchTop: "#1f1f1f",
    swatchBottom: "#141414",
  },
  {
    id: "sunset",
    label: "Sunset",
    css: "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)",
    swatchTop: "#f9ce34",
    swatchBottom: "#ee2a7b",
  },
  {
    id: "ocean",
    label: "Ocean",
    css: "linear-gradient(135deg, #2193b0, #6dd5ed)",
    swatchTop: "#2193b0",
    swatchBottom: "#6dd5ed",
  },
  {
    id: "forest",
    label: "Forest",
    css: "linear-gradient(135deg, #11998e, #38ef7d)",
    swatchTop: "#11998e",
    swatchBottom: "#38ef7d",
  },
  {
    id: "midnight",
    label: "Midnight",
    css: "linear-gradient(135deg, #232526, #414345)",
    swatchTop: "#232526",
    swatchBottom: "#414345",
  },
  {
    id: "berry",
    label: "Berry",
    css: "linear-gradient(135deg, #8e2de2, #4a00e0)",
    swatchTop: "#8e2de2",
    swatchBottom: "#4a00e0",
  },
];

const LOCAL_STRINGS: Record<
  MobileLocale,
  {
    liveTab: string;
    liveTitle: string;
    livePreviewNotice: string;
    cameraOn: string;
    cameraOff: string;
    toggleCamera: string;
    audiencePublic: string;
    audiencePractice: string;
    audienceCloseFriends: string;
    startLivePreview: string;
    livePreviewStarted: string;
    filtersLabel: string;
    audioPlaceholder: string;
    storyBgLabel: string;
    galleryPermDenied: string;
    grantGalleryPerm: string;
    openSystemPicker: string;
    loadMorePhotos: string;
    photoMode: string;
    videoMode: string;
    layoutMode: string;
  }
> = {
  "zh-CN": {
    liveTab: "直播",
    liveTitle: "直播预览",
    livePreviewNotice: "当前为直播预览模式：可测试镜头与受众设置，不会对外推流。",
    cameraOn: "预览镜头已开启",
    cameraOff: "点击下方按钮开启预览镜头",
    toggleCamera: "切换镜头预览",
    audiencePublic: "公开",
    audiencePractice: "练习模式",
    audienceCloseFriends: "挚友",
    startLivePreview: "开始直播预览",
    livePreviewStarted: "直播预览已就绪（仅本地预览，未推流）。",
    filtersLabel: "滤镜",
    audioPlaceholder: "添加音频名称（例如：原声）...",
    storyBgLabel: "快拍背景渐变",
    galleryPermDenied: "需要相册访问权限才能展示设备照片",
    grantGalleryPerm: "允许访问相册",
    openSystemPicker: "打开系统相册",
    loadMorePhotos: "加载更多照片",
    photoMode: "拍照",
    videoMode: "录像",
    layoutMode: "布局",
  },
  "zh-TW": {
    liveTab: "直播",
    liveTitle: "直播預覽",
    livePreviewNotice: "目前為直播預覽模式：可測試鏡頭與觀眾設定，不會對外串流。",
    cameraOn: "預覽鏡頭已開啟",
    cameraOff: "點擊下方按鈕開啟預覽鏡頭",
    toggleCamera: "切換鏡頭預覽",
    audiencePublic: "公開",
    audiencePractice: "練習模式",
    audienceCloseFriends: "摯友",
    startLivePreview: "開始直播預覽",
    livePreviewStarted: "直播預覽已就緒（僅本機預覽，未串流）。",
    filtersLabel: "濾鏡",
    audioPlaceholder: "新增音訊名稱（例如：原聲）...",
    storyBgLabel: "限時動態背景漸層",
    galleryPermDenied: "需要相簿存取權限才能顯示裝置照片",
    grantGalleryPerm: "允許存取相簿",
    openSystemPicker: "開啟系統相簿",
    loadMorePhotos: "載入更多照片",
    photoMode: "拍照",
    videoMode: "錄影",
    layoutMode: "版面",
  },
  en: {
    liveTab: "LIVE",
    liveTitle: "Live Preview",
    livePreviewNotice: "Live preview mode: test camera & audience settings locally without broadcasting.",
    cameraOn: "Camera preview active",
    cameraOff: "Tap below to enable live camera preview",
    toggleCamera: "Toggle Camera",
    audiencePublic: "Public",
    audiencePractice: "Practice",
    audienceCloseFriends: "Close Friends",
    startLivePreview: "Start Live Preview",
    livePreviewStarted: "Live preview is active (local preview only, no broadcast).",
    filtersLabel: "Filters",
    audioPlaceholder: "Add audio name (e.g. Original audio)...",
    storyBgLabel: "Story Background Gradient",
    galleryPermDenied: "Allow photo library access to browse your device gallery",
    grantGalleryPerm: "Allow Access",
    openSystemPicker: "System Picker",
    loadMorePhotos: "Load more",
    photoMode: "Photo",
    videoMode: "Video",
    layoutMode: "Layout",
  },
  ja: {
    liveTab: "ライブ",
    liveTitle: "ライブプレビュー",
    livePreviewNotice: "ライブプレビューモード：配信せずにカメラと公開範囲をテストできます。",
    cameraOn: "カメラプレビュー中",
    cameraOff: "下のボタンでカメラプレビューを開始",
    toggleCamera: "カメラ切替",
    audiencePublic: "公開",
    audiencePractice: "練習",
    audienceCloseFriends: "親しい友達",
    startLivePreview: "ライブプレビュー開始",
    livePreviewStarted: "ライブプレビューを開始しました（ローカルのみ）。",
    filtersLabel: "フィルター",
    audioPlaceholder: "音源名を追加（例：オリジナル音源）...",
    storyBgLabel: "ストーリーズ背景グラデーション",
    galleryPermDenied: "端末の写真を表示するにはアクセス許可が必要です",
    grantGalleryPerm: "アクセスを許可",
    openSystemPicker: "写真を選択",
    loadMorePhotos: "さらに読み込む",
    photoMode: "写真",
    videoMode: "動画",
    layoutMode: "レイアウト",
  },
  ko: {
    liveTab: "라이브",
    liveTitle: "라이브 미리보기",
    livePreviewNotice: "라이브 미리보기 모드: 실제 송출 없이 카메라와 공개 대상을 테스트할 수 있습니다.",
    cameraOn: "카메라 미리보기 켜짐",
    cameraOff: "아래 버튼을 눌러 카메라 미리보기를 켜세요",
    toggleCamera: "카메라 전환",
    audiencePublic: "전체 공개",
    audiencePractice: "연습 모드",
    audienceCloseFriends: "친한 친구",
    startLivePreview: "라이브 미리보기 시작",
    livePreviewStarted: "라이브 미리보기가 준비되었습니다 (로컬 전용).",
    filtersLabel: "필터",
    audioPlaceholder: "오디오 이름 추가 (예: 원본 오디오)...",
    storyBgLabel: "스토리 배경 그라데이션",
    galleryPermDenied: "기기 갤러리를 표시하려면 사진 접근 권한이 필요합니다",
    grantGalleryPerm: "접근 허용",
    openSystemPicker: "시스템 갤러리",
    loadMorePhotos: "더 불러오기",
    photoMode: "사진",
    videoMode: "동영상",
    layoutMode: "레이아웃",
  },
};

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function parseCreateMode(raw: string | undefined): CreateMode {
  if (raw === "story" || raw === "reels" || raw === "live" || raw === "post") {
    return raw;
  }
  return "post";
}

export default function CreatePostScreen() {
  const router = useRouter();
  const { mode: initialModeParam } = useLocalSearchParams<{ mode?: string }>();
  const { t, locale } = useTheme();
  const l = LOCAL_STRINGS[locale] || LOCAL_STRINGS.en;
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();

  const [mode, setMode] = useState<CreateMode>(() => parseCreateMode(initialModeParam));
  const [step, setStep] = useState<"select" | "details">("select");
  const [assets, setAssets] = useState<PickedAsset[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [multiSelect, setMultiSelect] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "4:5" | "16:9">("1:1");
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [poiSuggestions, setPoiSuggestions] = useState<
    Array<{ id: string; name: string; subtitle: string; fullLabel: string }>
  >([]);
  const [poiLoading, setPoiLoading] = useState(false);
  const poiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [collabInput, setCollabInput] = useState("");
  const [audioName, setAudioName] = useState("");
  const [selectedFilterId, setSelectedFilterId] = useState("normal");
  const [selectedGradientId, setSelectedGradientId] = useState("none");
  const [schedulePreset, setSchedulePreset] = useState<"now" | "1h" | "3h" | "24h">("now");
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsList, setDraftsList] = useState<
    Array<{
      id: string;
      status?: "PUBLISHED" | "DRAFT" | "SCHEDULED";
      scheduledAt?: string | null;
      caption: string | null;
      media: Array<{ mediaUrl: string; thumbnailUrl: string | null }>;
    }>
  >([]);
  const [submitting, setSubmitting] = useState(false);

  // Native camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"back" | "front">("back");
  const [cameraFlash, setCameraFlash] = useState<"off" | "on">("off");
  const [cameraCaptureMode, setCameraCaptureMode] = useState<"picture" | "video">("picture");
  const [cameraRecording, setCameraRecording] = useState(false);
  const [cameraRecordSec, setCameraRecordSec] = useState(0);
  const [cameraLayoutMode, setCameraLayoutMode] = useState(false);
  const [cameraLayoutTarget, setCameraLayoutTarget] = useState<2 | 4>(4);
  const [cameraLayoutShots, setCameraLayoutShots] = useState<PickedAsset[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();
  const cameraRef = useRef<CameraView>(null);
  const recordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live preview state
  const [liveCameraEnabled, setLiveCameraEnabled] = useState(false);
  const [liveFacing, setLiveFacing] = useState<"front" | "back">("front");
  const [liveAudience, setLiveAudience] = useState<LiveAudience>("public");

  // Device photo/video library state (expo-media-library)
  const [deviceAssets, setDeviceAssets] = useState<MediaLibrary.Asset[]>([]);
  const [galleryPerm, setGalleryPerm] = useState<"unknown" | "granted" | "denied">("unknown");
  const [galleryCursor, setGalleryCursor] = useState<string | undefined>(undefined);
  const [galleryHasMore, setGalleryHasMore] = useState(false);
  const [loadingGallery, setLoadingGallery] = useState(false);

  useEffect(() => {
    if (initialModeParam) {
      const parsed = parseCreateMode(initialModeParam);
      setMode(parsed);
      setStep("select");
    }
  }, [initialModeParam]);

  const resolveDeviceAsset = async (item: MediaLibrary.Asset): Promise<PickedAsset> => {
    let uri = item.uri;
    if (!uri.startsWith("file://")) {
      try {
        const info = await MediaLibrary.getAssetInfoAsync(item.id);
        if (info?.localUri) {
          uri = info.localUri;
        }
      } catch {
        // fallback to asset uri
      }
    }
    const isVideo = item.mediaType === MediaLibrary.MediaType.video;
    return {
      uri,
      mimeType: isVideo ? "video/mp4" : "image/jpeg",
      isVideo,
      assetId: item.id,
    };
  };

  const loadDeviceGallery = async (cursor?: string, autoSelectFirst = false) => {
    if (loadingGallery) return;
    setLoadingGallery(true);
    try {
      let perm = await MediaLibrary.getPermissionsAsync();
      if (!perm.granted) {
        perm = await MediaLibrary.requestPermissionsAsync();
      }
      if (!perm.granted) {
        setGalleryPerm("denied");
        return;
      }
      setGalleryPerm("granted");
      const mediaTypes =
        mode === "reels"
          ? [MediaLibrary.MediaType.video, MediaLibrary.MediaType.photo]
          : [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];
      const page = await MediaLibrary.getAssetsAsync({
        first: 40,
        after: cursor,
        mediaType: mediaTypes,
        sortBy: [MediaLibrary.SortBy.creationTime],
      });
      setDeviceAssets((prev) => {
        if (!cursor) return page.assets;
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...page.assets.filter((a) => !seen.has(a.id))];
      });
      setGalleryCursor(page.endCursor);
      setGalleryHasMore(page.hasNextPage);
      if (autoSelectFirst && !cursor && page.assets.length > 0) {
        const firstResolved = await resolveDeviceAsset(page.assets[0]);
        setAssets((prev) => {
          if (prev.length > 0) return prev;
          setActiveIndex(0);
          return [firstResolved];
        });
      }
    } catch {
      // ignore on unsupported environments
    } finally {
      setLoadingGallery(false);
    }
  };

  useEffect(() => {
    if (mode !== "live") {
      void loadDeviceGallery(undefined, true);
    }
    apiFetch<{ drafts?: typeof draftsList }>("/api/posts/drafts")
      .then((res) => {
        if (res.ok && Array.isArray(res.data.drafts)) {
          setDraftsList(res.data.drafts);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleToggleDeviceAsset = async (item: MediaLibrary.Asset) => {
    const existingIdx = assets.findIndex(
      (a) => a.assetId === item.id || a.uri === item.uri
    );
    if (mode === "post" && multiSelect) {
      if (existingIdx >= 0) {
        if (assets.length > 1) {
          setAssets((prev) => {
            const next = prev.filter((_, i) => i !== existingIdx);
            setActiveIndex((cur) => Math.min(cur, Math.max(0, next.length - 1)));
            return next;
          });
        } else {
          setActiveIndex(0);
        }
        return;
      }
      if (assets.length >= 10) return;
      const resolved = await resolveDeviceAsset(item);
      setAssets((prev) => {
        if (prev.some((a) => a.assetId === item.id || a.uri === resolved.uri)) {
          return prev;
        }
        const next = [...prev, resolved].slice(0, 10);
        setActiveIndex(next.length - 1);
        return next;
      });
      return;
    }

    if (existingIdx >= 0) {
      setActiveIndex(existingIdx);
      return;
    }
    const resolved = await resolveDeviceAsset(item);
    setAssets([resolved]);
    setActiveIndex(0);
  };

  const activeAsset = assets[activeIndex] ?? assets[0] ?? null;
  const activeFilter =
    FILTER_PRESETS.find((f) => f.id === selectedFilterId) ?? FILTER_PRESETS[0];
  const activeGradient =
    STORY_GRADIENTS.find((g) => g.id === selectedGradientId) ?? STORY_GRADIENTS[0];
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
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert(t.permissionTitle, t.cameraPermissionRequired);
        return;
      }
    }
    if (mode === "reels" && !micPerm?.granted) {
      await requestMicPerm();
    }
    setCameraCaptureMode(mode === "reels" ? "video" : "picture");
    setCameraLayoutMode(false);
    setCameraLayoutShots([]);
    setCameraRecording(false);
    setCameraRecordSec(0);
    setCameraOpen(true);
  };

  const toggleLiveCamera = async () => {
    if (liveCameraEnabled) {
      setLiveCameraEnabled(false);
      return;
    }
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert(t.permissionTitle, t.cameraPermissionRequired);
        return;
      }
    }
    setLiveCameraEnabled(true);
  };

  const cycleLiveAudience = () => {
    setLiveAudience((prev) =>
      prev === "public"
        ? "practice"
        : prev === "practice"
        ? "close_friends"
        : "public"
    );
  };

  const liveAudienceLabel =
    liveAudience === "public"
      ? l.audiencePublic
      : liveAudience === "practice"
      ? l.audiencePractice
      : l.audienceCloseFriends;

  const clearRecordTimer = () => {
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
  };

  const handleToggleRecordNative = async () => {
    if (!cameraRef.current) return;
    if (cameraRecording) {
      clearRecordTimer();
      try {
        cameraRef.current.stopRecording();
      } catch {
        // ignore
      }
      return;
    }
    if (!micPerm?.granted) {
      await requestMicPerm();
    }
    setCameraCaptureMode("video");
    setCameraRecording(true);
    setCameraRecordSec(0);
    clearRecordTimer();
    recordIntervalRef.current = setInterval(() => {
      setCameraRecordSec((s) => s + 1);
    }, 1000);
    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: 60 });
      if (video?.uri) {
        const nextAsset: PickedAsset = {
          uri: video.uri,
          mimeType: "video/mp4",
          isVideo: true,
        };
        setAssets([nextAsset]);
        setActiveIndex(0);
        setCameraOpen(false);
        if (mode === "story" || mode === "reels") {
          setStep("details");
        }
      }
    } catch {
      Alert.alert(t.errorTitle, t.cameraPermissionRequired);
    } finally {
      clearRecordTimer();
      setCameraRecording(false);
      setCameraRecordSec(0);
    }
  };

  const handleCaptureNative = async () => {
    if (!cameraRef.current || capturing) return;
    if (cameraCaptureMode === "video") {
      await handleToggleRecordNative();
      return;
    }
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.88 });
      if (photo?.uri) {
        const nextAsset: PickedAsset = {
          uri: photo.uri,
          mimeType: "image/jpeg",
          isVideo: false,
        };
        if (cameraLayoutMode) {
          const nextShots = [...cameraLayoutShots, nextAsset];
          if (nextShots.length >= cameraLayoutTarget) {
            setAssets(nextShots);
            setActiveIndex(0);
            setCameraLayoutShots([]);
            setCameraLayoutMode(false);
            setCameraOpen(false);
            if (mode === "story") {
              setStep("details");
            }
          } else {
            setCameraLayoutShots(nextShots);
          }
          return;
        }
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
    setLiveCameraEnabled(false);
    router.replace("/(tabs)");
  };

  const handleModeSwitch = (nextMode: CreateMode) => {
    setMode(nextMode);
    if (nextMode !== "live") {
      setLiveCameraEnabled(false);
    }
    if (nextMode !== "post") {
      setMultiSelect(false);
      setAssets((prev) => prev.slice(0, 1));
      setActiveIndex(0);
    }
  };

  const handlePublish = async (saveAsDraft = false) => {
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
            bgGradient: activeGradient.css || undefined,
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
        const filterCssValue =
          activeFilter.filterCss && activeFilter.filterCss !== "none"
            ? activeFilter.filterCss
            : undefined;
        const parsedTags = tagInput
          .split(/[\s,]+/)
          .map((s) => s.replace(/^@/, "").trim())
          .filter(Boolean)
          .slice(0, 20)
          .map((username, idx) => ({
            username,
            x: 25 + ((idx * 17) % 55),
            y: 30 + ((idx * 19) % 45),
          }));
        const parsedCollabs = collabInput
          .split(/[\s,]+/)
          .map((s) => s.replace(/^@/, "").trim())
          .filter(Boolean)
          .slice(0, 5);
        const scheduleOffsetMs =
          schedulePreset === "1h"
            ? 3_600_000
            : schedulePreset === "3h"
            ? 3 * 3_600_000
            : schedulePreset === "24h"
            ? 24 * 3_600_000
            : 0;
        const targetStatus = saveAsDraft
          ? "DRAFT"
          : scheduleOffsetMs > 0
          ? "SCHEDULED"
          : "PUBLISHED";
        const targetScheduledAt =
          targetStatus === "SCHEDULED"
            ? new Date(Date.now() + scheduleOffsetMs).toISOString()
            : null;
        const { ok, data } = await apiFetch<{ error?: string }>("/api/posts", {
          method: "POST",
          body: JSON.stringify({
            type: postType,
            status: targetStatus,
            scheduledAt: targetScheduledAt,
            caption: caption.trim(),
            location: location.trim() || undefined,
            audioName: mode === "reels" && audioName.trim() ? audioName.trim() : undefined,
            aspectRatio: mode === "reels" ? "9:16" : aspectRatio,
            taggedUsers: parsedTags,
            collaboratorUsernames: parsedCollabs,
            media: uploadedList.map((u) => ({
              mediaUrl: u.url,
              mediaType: u.mediaType,
              filterCss: filterCssValue,
            })),
          }),
        });
        if (!ok) throw new Error(data.error || t.postPublishFailed);
      }

      setAssets([]);
      setActiveIndex(0);
      setCaption("");
      setLocation("");
      setPoiSuggestions([]);
      setTagInput("");
      setCollabInput("");
      setAudioName("");
      setSchedulePreset("now");
      setSelectedFilterId("normal");
      setSelectedGradientId("none");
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
    mode === "story"
      ? t.story
      : mode === "reels"
      ? t.reels
      : mode === "live"
      ? l.liveTitle
      : t.newPost;

  const renderBottomModePill = () => (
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
            { key: "live", label: l.liveTab },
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
  );

  // Dark Live Preview Screen
  if (mode === "live") {
    return (
      <View style={styles.screen}>
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.iconBtn} onPress={handleClose}>
            <Ionicons name="close" size={28} color="#ffffff" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={cycleLiveAudience}
            style={styles.audiencePillBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="people-outline" size={15} color="#ffffff" />
            <Text style={styles.audiencePillText}>{liveAudienceLabel}</Text>
            <Ionicons name="chevron-down" size={14} color="rgba(255,255,255,0.75)" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setLiveFacing((f) => (f === "front" ? "back" : "front"))}
          >
            <Ionicons name="camera-reverse-outline" size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>

        <View style={styles.livePreviewCanvas}>
          {liveCameraEnabled && camPerm?.granted ? (
            <CameraView style={StyleSheet.absoluteFillObject} facing={liveFacing} />
          ) : (
            <View style={styles.livePlaceholder}>
              <View style={styles.liveIconCircle}>
                <Ionicons name="radio-outline" size={38} color="#ffffff" />
              </View>
              <Text style={styles.livePlaceholderTitle}>{l.liveTitle}</Text>
              <Text style={styles.livePlaceholderSub}>
                {liveCameraEnabled ? l.cameraOn : l.cameraOff}
              </Text>
            </View>
          )}

          {/* Top Live Notice Banner */}
          <View style={styles.liveNoticeBanner}>
            <Ionicons name="information-circle-outline" size={16} color="#ffd60a" />
            <Text style={styles.liveNoticeText}>{l.livePreviewNotice}</Text>
          </View>

          {/* Bottom Controls above Mode Pill */}
          <View
            style={[
              styles.liveControlsWrap,
              { bottom: Math.max(82, insets.bottom + 78) },
            ]}
          >
            <TouchableOpacity
              style={styles.liveToggleBtn}
              onPress={toggleLiveCamera}
              activeOpacity={0.8}
            >
              <Ionicons
                name={liveCameraEnabled ? "videocam" : "videocam-off-outline"}
                size={20}
                color="#ffffff"
              />
              <Text style={styles.liveToggleText}>{l.toggleCamera}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.liveGoBtn}
              activeOpacity={0.85}
              onPress={() => Alert.alert(l.liveTitle, l.livePreviewStarted)}
            >
              <View style={styles.liveGoInner}>
                <Ionicons name="radio" size={26} color="#ffffff" />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {renderBottomModePill()}
      </View>
    );
  }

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
            onPress={() => void handlePublish(false)}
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
              <View
                style={[
                  styles.detailsThumbWrap,
                  mode === "story" && activeGradient.css
                    ? { backgroundColor: activeGradient.swatchTop, padding: 3 }
                    : null,
                ]}
              >
                <Image
                  source={{ uri: activeAsset.uri }}
                  style={styles.detailsThumb}
                />
                {mode !== "story" && activeFilter.tintOverlay ? (
                  <View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFillObject,
                      { backgroundColor: activeFilter.tintOverlay, borderRadius: 8 },
                    ]}
                  />
                ) : null}
              </View>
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

          {/* Filter Preset Selector Strip (Post & Reels) */}
          {mode !== "story" && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>{l.filtersLabel}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterStrip}
              >
                {FILTER_PRESETS.map((preset) => {
                  const active = selectedFilterId === preset.id;
                  return (
                    <TouchableOpacity
                      key={preset.id}
                      onPress={() => setSelectedFilterId(preset.id)}
                      style={styles.filterItem}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.filterThumbBox,
                          active && styles.filterThumbBoxActive,
                        ]}
                      >
                        {activeAsset ? (
                          <Image
                            source={{ uri: activeAsset.uri }}
                            style={styles.filterThumbImg}
                          />
                        ) : (
                          <View
                            style={[
                              styles.filterThumbImg,
                              { backgroundColor: STUDIO_SURFACE },
                            ]}
                          />
                        )}
                        {preset.tintOverlay ? (
                          <View
                            pointerEvents="none"
                            style={[
                              StyleSheet.absoluteFillObject,
                              { backgroundColor: preset.tintOverlay },
                            ]}
                          />
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.filterLabel,
                          active && styles.filterLabelActive,
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Audio Name Input for Reels */}
          {mode === "reels" && (
            <View style={styles.iconInputWrap}>
              <Ionicons
                name="musical-notes-outline"
                size={18}
                color="rgba(255,255,255,0.7)"
              />
              <TextInput
                style={styles.iconInput}
                placeholder={l.audioPlaceholder}
                placeholderTextColor="rgba(255,255,255,0.45)"
                value={audioName}
                onChangeText={setAudioName}
                maxLength={120}
              />
            </View>
          )}

          {/* Story Background Gradient Selector */}
          {mode === "story" && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>{l.storyBgLabel}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.gradientStrip}
              >
                {STORY_GRADIENTS.map((grad) => {
                  const active = selectedGradientId === grad.id;
                  return (
                    <TouchableOpacity
                      key={grad.id}
                      onPress={() => setSelectedGradientId(grad.id)}
                      style={styles.gradientItem}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.gradientSwatch,
                          { backgroundColor: grad.swatchTop },
                          active && styles.gradientSwatchActive,
                        ]}
                      >
                        <View
                          style={[
                            styles.gradientSwatchHalf,
                            { backgroundColor: grad.swatchBottom },
                          ]}
                        />
                        {grad.id === "none" && (
                          <Ionicons
                            name="ban-outline"
                            size={18}
                            color="rgba(255,255,255,0.6)"
                            style={{ position: "absolute" }}
                          />
                        )}
                      </View>
                      <Text
                        style={[
                          styles.filterLabel,
                          active && styles.filterLabelActive,
                        ]}
                      >
                        {grad.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {mode !== "story" && (
            <>
              <View style={{ gap: 6 }}>
                <View style={styles.iconInputWrap}>
                  <Ionicons name="location-outline" size={18} color="rgba(255,255,255,0.65)" />
                  <TextInput
                    style={styles.iconInput}
                    placeholder={t.locationPlaceholder}
                    placeholderTextColor="rgba(255,255,255,0.45)"
                    value={location}
                    onFocus={() => {
                      if (poiSuggestions.length === 0) {
                        setPoiLoading(true);
                        apiFetch<{ places?: typeof poiSuggestions }>(
                          `/api/locations/search?q=${encodeURIComponent(location.trim())}&lang=${encodeURIComponent(locale)}`
                        )
                          .then((res) => {
                            if (res.ok && Array.isArray(res.data.places)) {
                              setPoiSuggestions(res.data.places);
                            }
                          })
                          .finally(() => setPoiLoading(false));
                      }
                    }}
                    onChangeText={(val) => {
                      setLocation(val);
                      if (poiTimerRef.current) clearTimeout(poiTimerRef.current);
                      poiTimerRef.current = setTimeout(() => {
                        setPoiLoading(true);
                        apiFetch<{ places?: typeof poiSuggestions }>(
                          `/api/locations/search?q=${encodeURIComponent(val.trim())}&lang=${encodeURIComponent(locale)}`
                        )
                          .then((res) => {
                            if (res.ok && Array.isArray(res.data.places)) {
                              setPoiSuggestions(res.data.places);
                            }
                          })
                          .finally(() => setPoiLoading(false));
                      }, 350);
                    }}
                  />
                  {poiLoading ? (
                    <ActivityIndicator size="small" color="rgba(255,255,255,0.65)" />
                  ) : location ? (
                    <TouchableOpacity
                      onPress={() => {
                        setLocation("");
                        setPoiSuggestions([]);
                      }}
                    >
                      <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.55)" />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {poiSuggestions.length > 0 && (
                  <View
                    style={{
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: STUDIO_BORDER,
                      backgroundColor: STUDIO_SURFACE,
                      overflow: "hidden",
                    }}
                  >
                    {poiSuggestions.slice(0, 5).map((place, idx) => (
                      <TouchableOpacity
                        key={place.id}
                        onPress={() => {
                          setLocation(place.fullLabel);
                          setPoiSuggestions([]);
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          borderTopWidth: idx > 0 ? 1 : 0,
                          borderTopColor: STUDIO_BORDER,
                        }}
                      >
                        <Text
                          style={{ color: "#ffffff", fontSize: 13, fontWeight: "600" }}
                          numberOfLines={1}
                        >
                          {place.name}
                        </Text>
                        {place.subtitle ? (
                          <Text
                            style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, marginTop: 2 }}
                            numberOfLines={1}
                          >
                            {place.subtitle}
                          </Text>
                        ) : null}
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
              <TextInput
                style={styles.locationInput}
                placeholder={
                  locale.startsWith("zh")
                    ? "标记用户（如 @karina @jennie）"
                    : "Tag people (e.g. @karina @jennie)"
                }
                placeholderTextColor="rgba(255,255,255,0.45)"
                value={tagInput}
                onChangeText={setTagInput}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.locationInput}
                placeholder={
                  locale.startsWith("zh")
                    ? "邀请协作者（如 @wonyoung）"
                    : "Invite collaborators (e.g. @wonyoung)"
                }
                placeholderTextColor="rgba(255,255,255,0.45)"
                value={collabInput}
                onChangeText={setCollabInput}
                autoCapitalize="none"
              />
            </>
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

          {mode !== "story" && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>
                {locale.startsWith("zh") ? "定时发布" : "Schedule"}
              </Text>
              <View style={styles.ratioRow}>
                {(
                  [
                    { key: "now", label: locale.startsWith("zh") ? "立即" : "Now" },
                    { key: "1h", label: "+1h" },
                    { key: "3h", label: "+3h" },
                    { key: "24h", label: "+24h" },
                  ] as const
                ).map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setSchedulePreset(opt.key)}
                    style={[
                      styles.ratioPill,
                      schedulePreset === opt.key && styles.ratioPillActive,
                    ]}
                  >
                    <Text style={styles.ratioText}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.publishBtn,
              (assets.length === 0 || submitting) && styles.disabled,
            ]}
            disabled={assets.length === 0 || submitting}
            onPress={() => void handlePublish(false)}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.publishBtnText}>
                {mode !== "story" && schedulePreset !== "now"
                  ? locale.startsWith("zh")
                    ? `定时发布 (${schedulePreset})`
                    : `Schedule (${schedulePreset})`
                  : t.share}
              </Text>
            )}
          </TouchableOpacity>

          {mode !== "story" && (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: STUDIO_SURFACE, borderWidth: 1, borderColor: STUDIO_BORDER },
                (assets.length === 0 || submitting) && styles.disabled,
              ]}
              disabled={assets.length === 0 || submitting}
              onPress={() => void handlePublish(true)}
            >
              <Text style={styles.publishBtnText}>
                {locale.startsWith("zh") ? "存为草稿" : "Save as Draft"}
              </Text>
            </TouchableOpacity>
          )}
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={styles.topTitle}>{headerTitle}</Text>
          {draftsList.length > 0 && (
            <TouchableOpacity
              onPress={() => setDraftsOpen(true)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 12,
                backgroundColor: "rgba(255,255,255,0.14)",
              }}
            >
              <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>
                {locale.startsWith("zh")
                  ? `草稿 (${draftsList.length})`
                  : `Drafts (${draftsList.length})`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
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

      {/* Drafts & Scheduled Posts Modal */}
      <Modal
        visible={draftsOpen}
        animationType="slide"
        onRequestClose={() => setDraftsOpen(false)}
      >
        <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topBar}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => setDraftsOpen(false)}>
              <Ionicons name="close" size={26} color="#ffffff" />
            </TouchableOpacity>
            <Text style={styles.topTitle}>
              {locale.startsWith("zh") ? "草稿箱与定时发布" : "Drafts & Scheduled"}
            </Text>
            <View style={{ width: 36 }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {draftsList.map((d) => (
              <View
                key={d.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: STUDIO_SURFACE,
                  borderWidth: 1,
                  borderColor: STUDIO_BORDER,
                }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: IG_BLUE, fontSize: 11, fontWeight: "700" }}>
                    {d.status === "SCHEDULED" && d.scheduledAt
                      ? `SCHEDULED · ${new Date(d.scheduledAt).toLocaleString()}`
                      : "DRAFT"}
                  </Text>
                  <Text style={{ color: "#ffffff", fontSize: 14 }} numberOfLines={2}>
                    {d.caption || "(No caption)"}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    const res = await apiFetch(`/api/posts/${d.id}/publish`, {
                      method: "POST",
                      body: JSON.stringify({}),
                    });
                    if (res.ok) {
                      setDraftsList((prev) => prev.filter((x) => x.id !== d.id));
                    }
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: IG_BLUE,
                  }}
                >
                  <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>
                    {locale.startsWith("zh") ? "发布" : "Publish"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    const res = await apiFetch(`/api/posts/${d.id}`, {
                      method: "DELETE",
                    });
                    if (res.ok) {
                      setDraftsList((prev) => prev.filter((x) => x.id !== d.id));
                    }
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: "rgba(237,73,86,0.2)",
                  }}
                >
                  <Text style={{ color: "#ED4956", fontSize: 12, fontWeight: "700" }}>
                    {t.deleteAction}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(96, insets.bottom + 80) }}
      >
        {/* Native Live Camera Modal (Photo / Video / Flash / Torch / Layout) */}
        <Modal
          visible={cameraOpen}
          animationType="slide"
          onRequestClose={() => {
            if (cameraRecording) {
              try {
                cameraRef.current?.stopRecording();
              } catch {
                // ignore
              }
            }
            clearRecordTimer();
            setCameraOpen(false);
          }}
        >
          <View style={{ flex: 1, backgroundColor: "#000000" }}>
            <CameraView
              ref={cameraRef}
              style={{ flex: 1 }}
              facing={cameraFacing}
              mode={cameraCaptureMode}
              flash={cameraFlash}
              enableTorch={cameraFlash === "on" && cameraCaptureMode === "video"}
            />

            {/* Layout Mode Overlay Grid */}
            {cameraLayoutMode && (
              <View
                pointerEvents="none"
                style={{
                  ...StyleSheet.absoluteFillObject,
                  flexDirection: "row",
                  flexWrap: "wrap",
                }}
              >
                {Array.from({ length: cameraLayoutTarget }).map((_, idx) => {
                  const shot = cameraLayoutShots[idx];
                  const isCurrent = idx === cameraLayoutShots.length;
                  return (
                    <View
                      key={idx}
                      style={{
                        width: cameraLayoutTarget === 4 ? "50%" : "100%",
                        height: "50%",
                        borderWidth: isCurrent ? 2 : 1,
                        borderColor: isCurrent ? "#ffffff" : "rgba(255,255,255,0.35)",
                        overflow: "hidden",
                      }}
                    >
                      {shot && (
                        <Image
                          source={{ uri: shot.uri }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="cover"
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* Top Controls: Close | Recording Timer / Layout Pills | Flash */}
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
                onPress={() => {
                  if (cameraRecording) {
                    try {
                      cameraRef.current?.stopRecording();
                    } catch {
                      // ignore
                    }
                  }
                  clearRecordTimer();
                  setCameraOpen(false);
                }}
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

              {cameraRecording ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 16,
                    backgroundColor: "#ED4956",
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: "#ffffff",
                    }}
                  />
                  <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "700" }}>
                    {formatDuration(cameraRecordSec)}
                  </Text>
                </View>
              ) : cameraLayoutMode ? (
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {([2, 4] as const).map((cnt) => (
                    <TouchableOpacity
                      key={cnt}
                      onPress={() => {
                        setCameraLayoutTarget(cnt);
                        setCameraLayoutShots([]);
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 14,
                        backgroundColor:
                          cameraLayoutTarget === cnt ? "#ffffff" : "rgba(0,0,0,0.55)",
                      }}
                    >
                      <Text
                        style={{
                          color: cameraLayoutTarget === cnt ? "#000000" : "#ffffff",
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        {cnt === 2 ? "1×2" : "2×2"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {cameraLayoutShots.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setCameraLayoutShots((prev) => prev.slice(0, -1))}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 14,
                        backgroundColor: "rgba(237,73,86,0.9)",
                      }}
                    >
                      <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "700" }}>
                        ↺ {cameraLayoutShots.length}/{cameraLayoutTarget}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <View />
              )}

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

            {/* Left Quick Tool: Layout Toggle */}
            {!cameraRecording && (
              <View
                style={{
                  position: "absolute",
                  left: 16,
                  top: "44%",
                  gap: 14,
                }}
              >
                <TouchableOpacity
                  onPress={() => {
                    const next = !cameraLayoutMode;
                    setCameraLayoutMode(next);
                    setCameraLayoutShots([]);
                    if (next) setCameraCaptureMode("picture");
                  }}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: cameraLayoutMode
                      ? "#ffffff"
                      : "rgba(0,0,0,0.45)",
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Ionicons
                    name="grid-outline"
                    size={20}
                    color={cameraLayoutMode ? "#000000" : "#ffffff"}
                  />
                </TouchableOpacity>
              </View>
            )}

            {/* Bottom Controls: Photo/Video Pill + Gallery / Shutter / Flip */}
            <View
              style={{
                position: "absolute",
                bottom: Math.max(28, insets.bottom + 20),
                left: 24,
                right: 24,
                gap: 16,
              }}
            >
              {!cameraRecording && (
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 8,
                  }}
                >
                  {(["picture", "video"] as const).map((m) => {
                    const active = cameraCaptureMode === m && !cameraLayoutMode;
                    return (
                      <TouchableOpacity
                        key={m}
                        onPress={() => {
                          setCameraLayoutMode(false);
                          setCameraLayoutShots([]);
                          setCameraCaptureMode(m);
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 5,
                          borderRadius: 16,
                          backgroundColor: active
                            ? "#ffffff"
                            : "rgba(0,0,0,0.5)",
                        }}
                      >
                        <Text
                          style={{
                            color: active ? "#000000" : "#ffffff",
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {m === "picture" ? l.photoMode : l.videoMode}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <TouchableOpacity
                  disabled={cameraRecording}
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
                    opacity: cameraRecording ? 0.4 : 1,
                  }}
                >
                  <Ionicons name="images-outline" size={22} color="#ffffff" />
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={capturing}
                  onPress={handleCaptureNative}
                  onLongPress={() => {
                    if (!cameraRecording && !cameraLayoutMode) {
                      void handleToggleRecordNative();
                    }
                  }}
                  style={{
                    width: 78,
                    height: 78,
                    borderRadius: 39,
                    borderWidth: 4,
                    borderColor:
                      cameraCaptureMode === "video" || cameraRecording
                        ? "#ED4956"
                        : "#ffffff",
                    padding: 5,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  {cameraRecording ? (
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 6,
                        backgroundColor: "#ED4956",
                      }}
                    />
                  ) : (
                    <View
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: 34,
                        backgroundColor:
                          cameraCaptureMode === "video" ? "#ED4956" : "#ffffff",
                        opacity: capturing ? 0.5 : 1,
                        justifyContent: "center",
                        alignItems: "center",
                      }}
                    >
                      {cameraLayoutMode && (
                        <Text style={{ color: "#000000", fontSize: 15, fontWeight: "800" }}>
                          {cameraLayoutShots.length}/{cameraLayoutTarget}
                        </Text>
                      )}
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={cameraRecording}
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
                    opacity: cameraRecording ? 0.4 : 1,
                  }}
                >
                  <Ionicons name="camera-reverse-outline" size={24} color="#ffffff" />
                </TouchableOpacity>
              </View>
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

        {/* 4-Column Media Grid: Camera Tile + Real Device Photo Library */}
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

          {/* Newly captured / externally picked items not yet in deviceAssets */}
          {assets
            .map((item, idx) => ({ item, idx }))
            .filter(
              ({ item }) =>
                !deviceAssets.some(
                  (d) => d.id === item.assetId || d.uri === item.uri
                )
            )
            .map(({ item, idx }) => {
              const isSelected = idx === activeIndex;
              return (
                <TouchableOpacity
                  key={`picked-${item.uri}-${idx}`}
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

          {/* Real Device Gallery Assets */}
          {deviceAssets.map((item) => {
            const selectedIdx = assets.findIndex(
              (a) => a.assetId === item.id || a.uri === item.uri
            );
            const isPicked = selectedIdx >= 0;
            const isFocused = isPicked && selectedIdx === activeIndex;
            const isVideo = item.mediaType === MediaLibrary.MediaType.video;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.85}
                onPress={() => void handleToggleDeviceAsset(item)}
                style={[styles.mediaTile, { width: tileSize, height: tileSize }]}
              >
                <Image source={{ uri: item.uri }} style={styles.tileImage} />
                {isFocused && <View style={styles.tileSelectedOverlay} />}
                {isVideo && (
                  <View style={styles.tileDurationBadge}>
                    <Text style={styles.tileDurationText}>
                      {formatDuration(item.duration)}
                    </Text>
                  </View>
                )}
                {isPicked ? (
                  <View
                    style={[
                      styles.tileIndexBadge,
                      styles.tileIndexBadgeActive,
                    ]}
                  >
                    <Text style={styles.tileIndexText}>{selectedIdx + 1}</Text>
                  </View>
                ) : multiSelect && mode === "post" ? (
                  <View style={styles.tileUnselectedBadge} />
                ) : null}
              </TouchableOpacity>
            );
          })}

          {/* System picker fallback tile */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => pickMedia(multiSelect)}
            style={[
              styles.addMoreTile,
              { width: tileSize, height: tileSize },
            ]}
          >
            <Ionicons name="images-outline" size={24} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        </View>

        {galleryPerm === "denied" && (
          <View style={styles.galleryPermCard}>
            <Text style={styles.galleryPermText}>{l.galleryPermDenied}</Text>
            <View style={styles.galleryPermActions}>
              <TouchableOpacity
                style={styles.galleryPermPrimaryBtn}
                onPress={() => void loadDeviceGallery(undefined, true)}
              >
                <Text style={styles.galleryPermPrimaryText}>{l.grantGalleryPerm}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.galleryPermSecondaryBtn}
                onPress={() => pickMedia(multiSelect)}
              >
                <Text style={styles.galleryPermSecondaryText}>{l.openSystemPicker}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {galleryHasMore && galleryPerm === "granted" && (
          <TouchableOpacity
            style={styles.loadMoreBtn}
            disabled={loadingGallery}
            onPress={() => void loadDeviceGallery(galleryCursor, false)}
          >
            {loadingGallery ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.loadMoreText}>{l.loadMorePhotos}</Text>
            )}
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Floating Bottom Dark Pill Switcher: 帖子 | 快拍 | REELS | 直播 */}
      {renderBottomModePill()}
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
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
  },
  modePillBtnActive: {
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  modePillText: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  modePillTextActive: {
    color: "#ffffff",
  },
  // Live Preview styles
  audiencePillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
  },
  audiencePillText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  livePreviewCanvas: {
    flex: 1,
    backgroundColor: "#0c0c0e",
    position: "relative",
    overflow: "hidden",
    borderRadius: 16,
    marginHorizontal: 6,
    marginBottom: 8,
  },
  livePlaceholder: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    gap: 10,
  },
  liveIconCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  livePlaceholderTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
  },
  livePlaceholderSub: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 14,
    textAlign: "center",
  },
  liveNoticeBanner: {
    position: "absolute",
    top: 14,
    left: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,0,0,0.62)",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.16)",
  },
  liveNoticeText: {
    flex: 1,
    color: "rgba(255,255,255,0.88)",
    fontSize: 12,
    lineHeight: 16,
  },
  liveControlsWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 16,
  },
  liveToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(28,28,30,0.85)",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.2)",
  },
  liveToggleText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  liveGoBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: "#ffffff",
    padding: 5,
    justifyContent: "center",
    alignItems: "center",
  },
  liveGoInner: {
    width: "100%",
    height: "100%",
    borderRadius: 34,
    backgroundColor: "#ed4956",
    justifyContent: "center",
    alignItems: "center",
  },
  // Details styles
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
  detailsThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: STUDIO_SURFACE,
  },
  detailsThumb: {
    width: "100%",
    height: "100%",
    borderRadius: 6,
    backgroundColor: STUDIO_SURFACE,
  },
  captionInput: {
    flex: 1,
    minHeight: 72,
    color: "#ffffff",
    fontSize: 15,
    textAlignVertical: "top",
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    fontWeight: "600",
  },
  filterStrip: {
    gap: 10,
    paddingVertical: 2,
  },
  filterItem: {
    alignItems: "center",
    gap: 5,
  },
  filterThumbBox: {
    width: 64,
    height: 64,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  filterThumbBoxActive: {
    borderColor: IG_BLUE,
  },
  filterThumbImg: {
    width: "100%",
    height: "100%",
  },
  filterLabel: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 11,
    fontWeight: "600",
  },
  filterLabelActive: {
    color: "#ffffff",
  },
  gradientStrip: {
    gap: 12,
    paddingVertical: 2,
  },
  gradientItem: {
    alignItems: "center",
    gap: 5,
  },
  gradientSwatch: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  gradientSwatchActive: {
    borderColor: IG_BLUE,
    borderWidth: 2.5,
  },
  gradientSwatchHalf: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "50%",
    opacity: 0.85,
  },
  iconInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: STUDIO_BORDER,
    backgroundColor: STUDIO_SURFACE,
    paddingHorizontal: 14,
  },
  iconInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 15,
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
  tileDurationBadge: {
    position: "absolute",
    bottom: 4,
    right: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  tileDurationText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "700",
  },
  tileUnselectedBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  galleryPermCard: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 14,
    backgroundColor: STUDIO_SURFACE,
    borderWidth: 1,
    borderColor: STUDIO_BORDER,
    alignItems: "center",
    gap: 12,
  },
  galleryPermText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    textAlign: "center",
  },
  galleryPermActions: {
    flexDirection: "row",
    gap: 10,
  },
  galleryPermPrimaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: IG_BLUE,
  },
  galleryPermPrimaryText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  galleryPermSecondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  galleryPermSecondaryText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  loadMoreBtn: {
    marginHorizontal: 16,
    marginTop: 12,
    height: 40,
    borderRadius: 10,
    backgroundColor: STUDIO_SURFACE,
    borderWidth: 1,
    borderColor: STUDIO_BORDER,
    justifyContent: "center",
    alignItems: "center",
  },
  loadMoreText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
  },
});
