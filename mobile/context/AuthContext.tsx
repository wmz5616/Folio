import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch, clearStoredToken, getStoredToken, setStoredToken } from "@/lib/api";

const CACHED_USER_KEY = "ig_mobile_cached_user";
const AUTH_REVALIDATE_TIMEOUT_MS = 5000;

export interface MobileUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string;
  isVerified: boolean;
  isPrivate: boolean;
}

async function readCachedUser(): Promise<MobileUser | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MobileUser> | null;
    if (parsed && typeof parsed.id === "string" && typeof parsed.username === "string") {
      return parsed as MobileUser;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeCachedUser(user: MobileUser): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

async function clearCachedUser(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CACHED_USER_KEY);
  } catch {
    // ignore storage errors
  }
}

interface AuthContextValue {
  user: MobileUser | null;
  loading: boolean;
  refreshMe: () => Promise<void>;
  login: (
    identifier: string,
    password: string,
    locale?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  register: (payload: {
    email: string;
    code: string;
    fullName: string;
    username: string;
    password: string;
    locale?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [loading, setLoading] = useState(true);
  const authVersionRef = useRef(0);

  const refreshMe = useCallback(async () => {
    const version = authVersionRef.current;
    const [token, cachedUser] = await Promise.all([
      getStoredToken(),
      readCachedUser(),
    ]);

    if (authVersionRef.current !== version) {
      return;
    }

    if (!token) {
      setUser(null);
      setLoading(false);
      void clearCachedUser();
      return;
    }

    if (cachedUser) {
      setUser(cachedUser);
      setLoading(false);
    }

    try {
      const { ok, status, data } = await apiFetch<{ user: MobileUser | null }>(
        "/api/auth/me",
        {},
        AUTH_REVALIDATE_TIMEOUT_MS
      );

      if (authVersionRef.current !== version) {
        return;
      }

      if (ok && data.user) {
        setUser(data.user);
        await writeCachedUser(data.user);
      } else if (status === 401) {
        await Promise.all([clearStoredToken(), clearCachedUser()]);
        setUser(null);
      }
    } finally {
      if (!cachedUser) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (identifier: string, password: string, locale = "zh-CN") => {
    const { ok, data } = await apiFetch<{ token?: string; user?: MobileUser; error?: string }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ identifier, password, locale }),
      }
    );
    if (!ok || !data.token || !data.user) {
      return { ok: false, error: data.error };
    }
    authVersionRef.current += 1;
    await Promise.all([setStoredToken(data.token), writeCachedUser(data.user)]);
    setUser(data.user);
    return { ok: true };
  };

  const register = async (payload: {
    email: string;
    code: string;
    fullName: string;
    username: string;
    password: string;
    locale?: string;
  }) => {
    const { ok, data } = await apiFetch<{ token?: string; user?: MobileUser; error?: string }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ ...payload, locale: payload.locale || "zh-CN" }),
      }
    );
    if (!ok || !data.token || !data.user) {
      return { ok: false, error: data.error };
    }
    authVersionRef.current += 1;
    await Promise.all([setStoredToken(data.token), writeCachedUser(data.user)]);
    setUser(data.user);
    return { ok: true };
  };

  const logout = async () => {
    authVersionRef.current += 1;
    await apiFetch("/api/auth/logout", { method: "POST" }, AUTH_REVALIDATE_TIMEOUT_MS).catch(
      () => {}
    );
    await Promise.all([clearStoredToken(), clearCachedUser()]);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, refreshMe, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
