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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";

const PILL_ROUTES = ["index", "explore", "reels", "profile"] as const;
const PILL_PADDING_H = 6;
const ORB_SIZE = 58;
const ROW_GAP = 10;

function getTabIcon(
  name: string,
  focused: boolean
): keyof typeof Ionicons.glyphMap {
  switch (name) {
    case "index":
      return focused ? "home" : "home-outline";
    case "explore":
      return focused ? "search" : "search-outline";
    case "reels":
      return focused ? "film" : "film-outline";
    case "profile":
      return focused ? "person-circle" : "person-circle-outline";
    default:
      return "ellipse-outline";
  }
}

/**
 * Apple iOS 26 Liquid Glass Floating Tab Bar + Detached (+) Action Orb
 * Works on BOTH Android (dimezisBlurView native blur) and iOS (UIVisualEffectView).
 */
export function LiquidGlassTabBar({ state, navigation }: BottomTabBarProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const maxPillW = Math.max(200, Math.min(windowWidth - 94, 336));
  const slotW = (maxPillW - PILL_PADDING_H * 2) / PILL_ROUTES.length;
  const maxLensX = (PILL_ROUTES.length - 1) * slotW;

  const currentRouteName = state.routes[state.index]?.name;
  const activePillIdx = PILL_ROUTES.indexOf(
    currentRouteName as (typeof PILL_ROUTES)[number]
  );
  const isReels = currentRouteName === "reels";
  const isCreate = currentRouteName === "create";

  const [scrubSlotIdx, setScrubSlotIdx] = useState<number | null>(null);

  const lensX = useRef(new Animated.Value(Math.max(0, activePillIdx) * slotW)).current;
  const lensScale = useRef(new Animated.Value(1)).current;

  const pillRef = useRef<View>(null);
  const pillOriginXRef = useRef(
    (windowWidth - (maxPillW + ROW_GAP + ORB_SIZE)) / 2
  );
  const slotWRef = useRef(slotW);
  const maxLensXRef = useRef(maxLensX);
  const isScrubbingRef = useRef(false);
  const lastScrubSlotRef = useRef<number | null>(null);
  const activePillIdxRef = useRef(activePillIdx);
  const currentRouteRef = useRef(currentRouteName);
  const navigationRef = useRef(navigation);

  slotWRef.current = slotW;
  maxLensXRef.current = maxLensX;
  activePillIdxRef.current = activePillIdx;
  currentRouteRef.current = currentRouteName;
  navigationRef.current = navigation;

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
        const clampedX = Math.max(0, Math.min(maxLensXRef.current, relX - slotWRef.current / 2));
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
        const clampedX = Math.max(0, Math.min(maxLensXRef.current, relX - slotWRef.current / 2));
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
          Animated.spring(lensX, {
            toValue: targetIdx * slotWRef.current,
            useNativeDriver: true,
            tension: 120,
            friction: 14,
          }).start();
          const targetRoute = PILL_ROUTES[targetIdx];
          if (targetRoute && targetRoute !== currentRouteRef.current) {
            navigationRef.current.navigate(targetRoute);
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

  const isDarkSurface = isReels || theme.mode === "dark";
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

  const navigateTo = (routeName: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigation.navigate(routeName);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { bottom: Math.max(12, insets.bottom + 8) },
      ]}
    >
      <View style={styles.row}>
        {/* Floating Liquid Glass Capsule Pill */}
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
                  onPress={() => navigateTo(routeName)}
                  style={[styles.slot, { width: slotW }]}
                >
                  <Ionicons
                    name={getTabIcon(routeName, focused)}
                    size={routeName === "profile" ? 26 : 24}
                    color={iconColor}
                  />
                </TouchableOpacity>
              );
            })}
          </BlurView>
        </View>

        {/* Detached Circular Liquid Glass Create (+) Orb */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigateTo("create")}
          style={[
            styles.orbOuter,
            {
              borderColor,
              shadowColor: "#000",
            },
          ]}
        >
          <BlurView
            intensity={Platform.OS === "android" ? 55 : 75}
            tint={blurTint}
            experimentalBlurMethod="dimezisBlurView"
            style={[
              styles.orbBlur,
              { backgroundColor: isCreate ? theme.primaryButton : surfaceBg },
            ]}
          >
            <Ionicons
              name="add"
              size={28}
              color={isCreate ? "#ffffff" : iconColor}
            />
          </BlurView>
        </TouchableOpacity>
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: ROW_GAP,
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
  orbOuter: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    borderWidth: 0.75,
    overflow: "hidden",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  orbBlur: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
