import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { LiquidGlassTabBar } from "@/components/LiquidGlassTabBar";

export default function TabsLayout() {
  const { theme, t } = useTheme();
  const router = useRouter();

  return (
    <Tabs
      tabBar={(props) => <LiquidGlassTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: theme.bg },
        headerTintColor: theme.text,
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Instagram",
          headerTitleStyle: { fontSize: 22, fontWeight: "700" },
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 18, marginRight: 16 }}>
              <TouchableOpacity onPress={() => router.push("/notifications")}>
                <Ionicons name="heart-outline" size={25} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push("/messages")}>
                <Ionicons name="paper-plane-outline" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
          ),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: t.explore,
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "search" : "search-outline"} size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: t.create,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "add-circle" : "add-circle-outline"} size={size + 2} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="reels"
        options={{
          title: t.reels,
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "film" : "film-outline"} size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t.profile,
          headerRight: () => (
            <TouchableOpacity
              onPress={() => router.push("/settings")}
              style={{ marginRight: 16 }}
            >
              <Ionicons name="menu-outline" size={26} color={theme.text} />
            </TouchableOpacity>
          ),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "person-circle" : "person-circle-outline"} size={size + 2} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
