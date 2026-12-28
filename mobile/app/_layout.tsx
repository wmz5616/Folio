import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { InstagramLogoIcon } from "@/components/InstagramIcons";

function RootNavigator() {
  const { user, loading } = useAuth();
  const { theme } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const didInitialAuthRedirectRef = useRef(false);

  useEffect(() => {
    if (loading) return;
    const segmentList = segments as string[];
    const inAuthGroup = segmentList[0] === "(auth)";
    if (!user) {
      if (!inAuthGroup || !didInitialAuthRedirectRef.current) {
        didInitialAuthRedirectRef.current = true;
        if (segmentList[0] !== "(auth)" || segmentList[1] !== "login") {
          router.replace("/(auth)/login");
        }
      }
    } else {
      didInitialAuthRedirectRef.current = false;
      if (inAuthGroup) {
        router.replace("/(tabs)");
      }
    }
  }, [user, loading, segments, router]);

  const segmentList = segments as string[];
  const isDarkSurfaceRoute =
    segmentList[0] === "story" ||
    (segmentList[0] === "(tabs)" && segmentList[1] === "reels");
  const statusBarStyle =
    isDarkSurfaceRoute || theme.mode === "dark" ? "light" : "dark";

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.bg,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <StatusBar style={statusBarStyle} />
        <InstagramLogoIcon size={76} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={statusBarStyle} />
      <Stack
        screenOptions={{
          headerShown: false,
          gestureEnabled: true,
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" redirect={!user} />
        <Stack.Screen
          name="post/[id]"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
            title: "",
          }}
        />
        <Stack.Screen
          name="user/[username]"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
            title: "",
          }}
        />
        <Stack.Screen
          name="notifications"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="messages"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="chat/[id]"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
            title: "",
          }}
        />
        <Stack.Screen
          name="story"
          options={{
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="tag/[tag]"
          options={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.bg },
            headerTintColor: theme.text,
            headerShadowVisible: false,
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  useFonts(Ionicons.font);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
