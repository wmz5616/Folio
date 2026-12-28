import React, { useEffect, useRef } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  Dimensions,
} from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";

const PILL_ROUTES = ["index", "explore", "reels", "profile"] as const;
const MAX_PILL_W = Math.min(Dimensions.get("window").width - 94, 336);
const SLOT_W = (MAX_PILL_W - 12) / PILL_ROUTES.length;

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
  const currentRouteName = state.routes[state.index]?.name;
  const activePillIdx = PILL_ROUTES.indexOf(
    currentRouteName as (typeof PILL_ROUTES)[number]
  );
  const isReels = currentRouteName === "reels";
  const isCreate = currentRouteName === "create";

  const lensX = useRef(new Animated.Value(Math.max(0, activePillIdx) * SLOT_W)).current;

  useEffect(() => {
    if (activePillIdx < 0) return;
    Animated.spring(lensX, {
      toValue: activePillIdx * SLOT_W,
      useNativeDriver: true,
      tension: 120,
      friction: 14,
    }).start();
  }, [activePillIdx, lensX]);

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
          style={[
            styles.pillOuter,
            {
              width: MAX_PILL_W,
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
            {activePillIdx >= 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.lens,
                  {
                    width: SLOT_W,
                    backgroundColor: lensBg,
                    borderColor: isDarkSurface
                      ? "rgba(255,255,255,0.2)"
                      : "rgba(255,255,255,0.9)",
                    transform: [{ translateX: lensX }],
                  },
                ]}
              />
            )}

            {PILL_ROUTES.map((routeName) => {
              const focused = currentRouteName === routeName;
              return (
                <TouchableOpacity
                  key={routeName}
                  activeOpacity={0.7}
                  onPress={() => navigateTo(routeName)}
                  style={[styles.slot, { width: SLOT_W }]}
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
              name={isCreate ? "add" : "add"}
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
    gap: 10,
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
    paddingHorizontal: 6,
  },
  lens: {
    position: "absolute",
    top: 5,
    bottom: 5,
    left: 6,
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
    width: 58,
    height: 58,
    borderRadius: 29,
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
