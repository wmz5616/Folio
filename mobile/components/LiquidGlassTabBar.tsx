import React, { useEffect, useRef, useState } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  PanResponder,
  useWindowDimensions,
} from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { Image as ExpoImage } from "expo-image";
import * as Haptics from "expo-haptics";
import Svg, { Circle, Path } from "react-native-svg";
import {
  HomeIcon,
  ReelsIcon,
  MessengerIcon,
  SearchIcon,
} from "@/components/InstagramIcons";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { resolveMediaUrl } from "@/lib/api";

const PILL_ROUTES = ["index", "reels", "messages", "explore", "profile"] as const;
type PillRoute = (typeof PILL_ROUTES)[number];
const PILL_PADDING_H = 6;

function ProfileFallbackIcon({
  size = 25,
  color = "#0c1014",
  active = false,
}: {
  size?: number;
  color?: string;
  active?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="12"
        r="9.5"
        stroke={color}
        strokeWidth={active ? "2.4" : "1.9"}
      />
      <Circle cx="12" cy="9.2" r="3" fill={active ? color : "none"} stroke={color} strokeWidth="1.8" />
      <Path
        d="M6.8 18.4c1.2-2.2 3.1-3.4 5.2-3.4s4 1.2 5.2 3.4"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function renderTabIcon(name: PillRoute, focused: boolean, color: string) {
  switch (name) {
    case "index":
      return <HomeIcon size={24} color={color} active={focused} />;
    case "reels":
      return <ReelsIcon size={24} color={color} active={focused} />;
    case "messages":
      return <MessengerIcon size={24} color={color} active={focused} />;
    case "explore":
      return <SearchIcon size={24} color={color} active={focused} />;
    case "profile":
      return <ProfileFallbackIcon size={25} color={color} active={focused} />;
  }
}

/**
 * Centered 5-tab Floating Liquid Glass Capsule Tab Bar
 * Matches Android Instagram order: Home, Reels, Direct/Messages, Search/Explore, Profile.
 */
export function LiquidGlassTabBar({ state, navigation }: BottomTabBarProps) {
  const { theme } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  const maxPillW = Math.max(250, Math.min(windowWidth - 32, 344));
  const slotW = (maxPillW - PILL_PADDING_H * 2) / PILL_ROUTES.length;
  const maxLensX = (PILL_ROUTES.length - 1) * slotW;

  const currentRouteName = state.routes[state.index]?.name;
  const activePillIdx = PILL_ROUTES.indexOf(currentRouteName as PillRoute);
  const isCreate = currentRouteName === "create";

  const [scrubSlotIdx, setScrubSlotIdx] = useState<number | null>(null);

  const lensX = useRef(
    new Animated.Value(Math.max(0, activePillIdx) * slotW)
  ).current;
  const lensScale = useRef(new Animated.Value(1)).current;

  const pillRef = useRef<View>(null);
  const pillOriginXRef = useRef((windowWidth - maxPillW) / 2);
  const slotWRef = useRef(slotW);
  const maxLensXRef = useRef(maxLensX);
  const isScrubbingRef = useRef(false);
  const lastScrubSlotRef = useRef<number | null>(null);
  const activePillIdxRef = useRef(activePillIdx);
  const currentRouteRef = useRef(currentRouteName);
  const navigationRef = useRef(navigation);
  const routerRef = useRef(router);

  slotWRef.current = slotW;
  maxLensXRef.current = maxLensX;
  activePillIdxRef.current = activePillIdx;
  currentRouteRef.current = currentRouteName;
  navigationRef.current = navigation;
  routerRef.current = router;

  useEffect(() => {
    if (activePillIdx < 0 || isScrubbingRef.current) return;
    Animated.spring(lensX, {
      toValue: activePillIdx * slotW,
      useNativeDriver: true,
      tension: 120,
      friction: 14,
    }).start();
  }, [activePillIdx, lensX, slotW]);

  const measurePillOrigin = () => {
    pillRef.current?.measureInWindow((x) => {
      if (typeof x === "number" && Number.isFinite(x)) {
        pillOriginXRef.current = x;
      }
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_evt, gestureState) =>
        Math.abs(gestureState.dx) > 6 &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
      onMoveShouldSetPanResponderCapture: (_evt, gestureState) =>
        Math.abs(gestureState.dx) > 8 &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (_evt, gestureState) => {
        isScrubbingRef.current = true;
        measurePillOrigin();
        Animated.spring(lensScale, {
          toValue: 1.06,
          useNativeDriver: true,
          tension: 180,
          friction: 14,
        }).start();

        const pointerX =
          gestureState.moveX > 0
            ? gestureState.moveX
            : gestureState.x0 + gestureState.dx;
        const relX = pointerX - pillOriginXRef.current - PILL_PADDING_H;
        const clampedX = Math.max(
          0,
          Math.min(maxLensXRef.current, relX - slotWRef.current / 2)
        );
        lensX.setValue(clampedX);

        const initialSlot = Math.max(
          0,
          Math.min(PILL_ROUTES.length - 1, Math.floor(relX / slotWRef.current))
        );
        lastScrubSlotRef.current = initialSlot;
        setScrubSlotIdx(initialSlot);
        if (initialSlot !== activePillIdxRef.current) {
          Haptics.selectionAsync().catch(() => {});
        }
      },
      onPanResponderMove: (_evt, gestureState) => {
        const pointerX =
          gestureState.moveX > 0
            ? gestureState.moveX
            : gestureState.x0 + gestureState.dx;
        const relX = pointerX - pillOriginXRef.current - PILL_PADDING_H;
        const clampedX = Math.max(
          0,
          Math.min(maxLensXRef.current, relX - slotWRef.current / 2)
        );
        lensX.setValue(clampedX);

        const nextSlot = Math.max(
          0,
          Math.min(PILL_ROUTES.length - 1, Math.floor(relX / slotWRef.current))
        );
        if (nextSlot !== lastScrubSlotRef.current) {
          lastScrubSlotRef.current = nextSlot;
          setScrubSlotIdx(nextSlot);
          Haptics.selectionAsync().catch(() => {});
        }
      },
      onPanResponderRelease: () => {
        isScrubbingRef.current = false;
        const targetIdx = lastScrubSlotRef.current;
        lastScrubSlotRef.current = null;
        setScrubSlotIdx(null);

        Animated.spring(lensScale, {
          toValue: 1,
          useNativeDriver: true,
          tension: 180,
          friction: 14,
        }).start();

        if (targetIdx !== null) {
          const targetRoute = PILL_ROUTES[targetIdx];
          if (targetRoute === "messages") {
            if (activePillIdxRef.current >= 0) {
              Animated.spring(lensX, {
                toValue: activePillIdxRef.current * slotWRef.current,
                useNativeDriver: true,
                tension: 120,
                friction: 14,
              }).start();
            }
            routerRef.current.push("/messages");
          } else {
            Animated.spring(lensX, {
              toValue: targetIdx * slotWRef.current,
              useNativeDriver: true,
              tension: 120,
              friction: 14,
            }).start();
            if (targetRoute && targetRoute !== currentRouteRef.current) {
              navigationRef.current.navigate(targetRoute);
            }
          }
        } else if (activePillIdxRef.current >= 0) {
          Animated.spring(lensX, {
            toValue: activePillIdxRef.current * slotWRef.current,
            useNativeDriver: true,
            tension: 120,
            friction: 14,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        isScrubbingRef.current = false;
        lastScrubSlotRef.current = null;
        setScrubSlotIdx(null);

        Animated.spring(lensScale, {
          toValue: 1,
          useNativeDriver: true,
          tension: 180,
          friction: 14,
        }).start();

        if (activePillIdxRef.current >= 0) {
          Animated.spring(lensX, {
            toValue: activePillIdxRef.current * slotWRef.current,
            useNativeDriver: true,
            tension: 120,
            friction: 14,
          }).start();
        }
      },
    })
  ).current;

  if (isCreate) {
    return null;
  }

  // Unified Light/Dark theme glass colors across all tabs
  const isDarkSurface = theme.mode === "dark";
  const blurTint = isDarkSurface ? "dark" : "light";
  const iconColor = isDarkSurface ? "#ffffff" : "#0c1014";
  const surfaceBg = isDarkSurface
    ? "rgba(24, 28, 34, 0.56)"
    : "rgba(255, 255, 255, 0.68)";
  const borderColor = isDarkSurface
    ? "rgba(255, 255, 255, 0.22)"
    : "rgba(255, 255, 255, 0.85)";
  const lensBg = isDarkSurface
    ? "rgba(255, 255, 255, 0.18)"
    : "rgba(0, 0, 0, 0.08)";

  const showLens = activePillIdx >= 0 || scrubSlotIdx !== null;
  const avatarUri = resolveMediaUrl(user?.avatarUrl);

  const handleSlotPress = (routeName: PillRoute) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (routeName === "messages") {
      router.push("/messages");
      return;
    }
    navigation.navigate(routeName);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(12, insets.bottom + 8) }]}
    >
      <View
        ref={pillRef}
        onLayout={measurePillOrigin}
        {...panResponder.panHandlers}
        style={[
          styles.pillOuter,
          {
            width: maxPillW,
            borderColor,
            shadowColor: "#000",
          },
        ]}
      >
        <BlurView
          intensity={Platform.OS === "android" ? 55 : 75}
          tint={blurTint}
          experimentalBlurMethod="dimezisBlurView"
          style={[styles.pillBlur, { backgroundColor: surfaceBg }]}
        >
          {/* Gliding Liquid Lens */}
          {showLens && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.lens,
                {
                  width: slotW,
                  backgroundColor: lensBg,
                  borderColor: isDarkSurface
                    ? "rgba(255,255,255,0.2)"
                    : "rgba(255,255,255,0.9)",
                  transform: [{ translateX: lensX }, { scale: lensScale }],
                },
              ]}
            />
          )}

          {PILL_ROUTES.map((routeName, idx) => {
            const focused =
              scrubSlotIdx !== null
                ? scrubSlotIdx === idx
                : currentRouteName === routeName;
            return (
              <TouchableOpacity
                key={routeName}
                activeOpacity={0.7}
                onPress={() => handleSlotPress(routeName)}
                style={[styles.slot, { width: slotW }]}
              >
                {routeName === "profile" && avatarUri ? (
                  <ExpoImage
                    source={{ uri: avatarUri }}
                    style={styles.profileAvatar}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  renderTabIcon(routeName, focused, iconColor)
                )}
              </TouchableOpacity>
            );
          })}
        </BlurView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 50,
  },
  pillOuter: {
    height: 58,
    borderRadius: 29,
    borderWidth: 0.75,
    overflow: "hidden",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  pillBlur: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: PILL_PADDING_H,
  },
  lens: {
    position: "absolute",
    top: 5,
    bottom: 5,
    left: PILL_PADDING_H,
    borderRadius: 24,
    borderWidth: 0.5,
  },
  slot: {
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2,
  },
  profileAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
});
