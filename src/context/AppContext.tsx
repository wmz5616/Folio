"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import type { UserSummary, PostDTO, MessageDTO } from "@/types/instagram";
import {
  DEFAULT_LOCALE,
  getMessages,
  isValidLocale,
  type Locale,
  type Messages,
} from "@/i18n";
import { findOfficialLanguage } from "@/lib/settings-catalog";
import { detectClientPlatform } from "@/lib/platform";

export interface CurrentUser extends UserSummary {
  email: string;
  gender?: string | null;
}

type DrawerType = null | "search" | "notifications";

interface AppContextValue {
  user: CurrentUser | null;
  authLoading: boolean;
  isIOS: boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;
  setTheme: (theme: "light" | "dark") => void;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  languageCode: string;
  setLanguageCode: (code: string) => void;
  t: Messages;
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  unreadMessages: number;
  setUnreadMessages: React.Dispatch<React.SetStateAction<number>>;
  activeDrawer: DrawerType;
  setActiveDrawer: (drawer: DrawerType) => void;
  toggleDrawer: (drawer: "search" | "notifications") => void;
  createModalOpen: boolean;
  createModalMode: "post" | "reel" | "story" | "live";
  openCreateModal: (mode?: "post" | "reel" | "story" | "live") => void;
  closeCreateModal: () => void;
  activePostModalId: string | null;
  postModalCommentsOnly: boolean;
  postModalHighlightCommentId: string | null;
  openPostModal: (
    postId: string,
    options?: { commentsOnly?: boolean; highlightCommentId?: string | null }
  ) => void;
  closePostModal: () => void;
  sharePostTarget: PostDTO | null;
  openShareModal: (post: PostDTO) => void;
  closeShareModal: () => void;
  feedVersion: number;
  bumpFeedVersion: () => void;
  storyVersion: number;
  bumpStoryVersion: () => void;
  refreshMe: () => Promise<void>;
  switchAccount: (username: string) => Promise<void>;
  logout: () => Promise<void>;
  subscribeRealtimeMessage: (
    cb: (data: { conversationId: string; message: MessageDTO }) => void
  ) => () => void;
  subscribeRealtimeDirectEvent: (
    cb: (evt: {
      type: "typing" | "read_receipt" | "message_reaction";
      payload: Record<string, unknown>;
    }) => void
  ) => () => void;
  subscribeRealtimeCallSignal: (
    cb: (payload: Record<string, unknown>) => void
  ) => () => void;
  subscribeRealtimeLiveSignal: (
    cb: (payload: Record<string, unknown>) => void
  ) => () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function writePrefCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // ignore cookie write errors
  }
}

interface AppProviderProps {
  children: React.ReactNode;
  initialTheme?: "light" | "dark";
  initialLocale?: Locale;
  initialLanguageCode?: string;
  initialPlatform?: "ios" | "web";
}

export function AppProvider({
  children,
  initialTheme = "light",
  initialLocale = DEFAULT_LOCALE,
  initialLanguageCode = DEFAULT_LOCALE,
  initialPlatform = "web",
}: AppProviderProps) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isIOS, setIsIOS] = useState(initialPlatform === "ios");
  const [theme, setThemeState] = useState<"light" | "dark">(initialTheme);
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [languageCode, setLanguageCodeState] = useState<string>(initialLanguageCode);

  useEffect(() => {
    const platform = detectClientPlatform();
    const ios = platform === "ios";
    setIsIOS(ios);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-platform", platform);
    }
    if (typeof window !== "undefined" && window.matchMedia) {
      const saved = window.localStorage.getItem("ig-theme");
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      if (saved !== "light" && saved !== "dark") {
        const sysTheme: "light" | "dark" = mq.matches ? "dark" : "light";
        setThemeState(sysTheme);
        document.documentElement.setAttribute("data-theme", sysTheme);
      }
      const onChange = (e: MediaQueryListEvent) => {
        const curSaved = window.localStorage.getItem("ig-theme");
        if (curSaved !== "light" && curSaved !== "dark") {
          const next: "light" | "dark" = e.matches ? "dark" : "light";
          setThemeState(next);
          document.documentElement.setAttribute("data-theme", next);
        }
      };
      mq.addEventListener?.("change", onChange);
      return () => mq.removeEventListener?.("change", onChange);
    }
  }, []);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [activeDrawer, setActiveDrawer] = useState<DrawerType>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalMode, setCreateModalMode] = useState<
    "post" | "reel" | "story" | "live"
  >("post");
  const [activePostModalId, setActivePostModalId] = useState<string | null>(null);
  const [postModalCommentsOnly, setPostModalCommentsOnly] = useState(false);
  const [postModalHighlightCommentId, setPostModalHighlightCommentId] = useState<string | null>(null);
  const [sharePostTarget, setSharePostTarget] = useState<PostDTO | null>(null);
  const [feedVersion, setFeedVersion] = useState(0);
  const [storyVersion, setStoryVersion] = useState(0);

  const messageListenersRef = useRef(
    new Set<(data: { conversationId: string; message: MessageDTO }) => void>()
  );
  const directEventListenersRef = useRef(
    new Set<
      (evt: {
        type: "typing" | "read_receipt" | "message_reaction";
        payload: Record<string, unknown>;
      }) => void
    >()
  );
  const callSignalListenersRef = useRef(
    new Set<(payload: Record<string, unknown>) => void>()
  );
  const liveSignalListenersRef = useRef(
    new Set<(payload: Record<string, unknown>) => void>()
  );
  const prefWriteSeqRef = useRef(0);

  const applyTheme = useCallback((next: "light" | "dark") => {
    setThemeState(next);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("ig-theme", next);
      } catch {
        // ignore storage errors
      }
      writePrefCookie("ig_theme", next);
    }
  }, []);

  const applyLocale = useCallback((next: Locale, rawCode?: string) => {
    const code = rawCode || next;
    setLocaleState(next);
    setLanguageCodeState(code);
    if (typeof document !== "undefined") {
      document.documentElement.lang = code;
      try {
        localStorage.setItem("ig-locale", next);
        localStorage.setItem("ig-language-code", code);
      } catch {
        // ignore storage errors
      }
      writePrefCookie("ig_locale", next);
      writePrefCookie("ig_lang", code);
    }
  }, []);

  const applyReduceMotion = useCallback((reduce: boolean) => {
    if (typeof document !== "undefined") {
      if (reduce) {
        document.documentElement.setAttribute("data-reduce-motion", "true");
      } else {
        document.documentElement.removeAttribute("data-reduce-motion");
      }
      try {
        localStorage.setItem("ig-reduce-motion", reduce ? "1" : "0");
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const seqAtStart = prefWriteSeqRef.current;
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
        setUnreadNotifications(data.unreadNotifications ?? 0);
        setUnreadMessages(data.unreadMessages ?? 0);
        // Only apply server preferences if no newer local write happened while /api/auth/me was in-flight
        if (seqAtStart === prefWriteSeqRef.current) {
          if (data.user?.themePreference === "dark" || data.user?.themePreference === "light") {
            applyTheme(data.user.themePreference);
          }
          if (data.user?.languagePreference) {
            const langItem = findOfficialLanguage(data.user.languagePreference);
            applyLocale(langItem.appLocale, langItem.code);
          }
          if (data.user?.settingsJson && typeof data.user.settingsJson === "object") {
            applyReduceMotion(Boolean((data.user.settingsJson as Record<string, unknown>).reduceMotion));
          }
        }
      }
    } catch {
      // ignore network error on startup
    } finally {
      setAuthLoading(false);
    }
  }, [applyTheme, applyLocale, applyReduceMotion]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const savedTheme = localStorage.getItem("ig-theme");
        if (savedTheme === "dark" || savedTheme === "light") {
          applyTheme(savedTheme);
        }
        const savedLangCode = localStorage.getItem("ig-language-code");
        const savedLocale = localStorage.getItem("ig-locale");
        if (savedLangCode) {
          const langItem = findOfficialLanguage(savedLangCode);
          applyLocale(langItem.appLocale, langItem.code);
        } else if (isValidLocale(savedLocale)) {
          applyLocale(savedLocale, savedLocale);
        }
        const savedReduceMotion = localStorage.getItem("ig-reduce-motion");
        if (savedReduceMotion === "1") {
          applyReduceMotion(true);
        }
        // Preserve open Post Detail / Create modal across HMR & page reloads on the same route
        const curPath = window.location.pathname;
        const savedPostModal = sessionStorage.getItem("ig-open-post-modal");
        if (savedPostModal) {
          const parsed = JSON.parse(savedPostModal) as {
            postId?: string;
            commentsOnly?: boolean;
            highlightCommentId?: string | null;
            pathname?: string;
          };
          if (parsed?.postId && parsed.pathname === curPath) {
            setPostModalCommentsOnly(Boolean(parsed.commentsOnly));
            setPostModalHighlightCommentId(parsed.highlightCommentId ?? null);
            setActivePostModalId(parsed.postId);
          } else {
            sessionStorage.removeItem("ig-open-post-modal");
          }
        }
        const savedCreateModal = sessionStorage.getItem("ig-open-create-modal");
        if (savedCreateModal) {
          const parsed = JSON.parse(savedCreateModal) as {
            mode?: "post" | "reel" | "story" | "live";
            pathname?: string;
          };
          if (parsed?.mode && parsed.pathname === curPath) {
            setCreateModalMode(parsed.mode);
            setCreateModalOpen(true);
          } else {
            sessionStorage.removeItem("ig-open-create-modal");
          }
        }
      } catch {
        // ignore storage access errors
      }
    }
    refreshMe();
  }, [applyTheme, applyLocale, applyReduceMotion, refreshMe]);

  // Presence heartbeat (delayed 3s so it never competes with initial page data)
  useEffect(() => {
    if (!user?.id) return;
    const ping = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetch("/api/users/presence", { method: "POST" }).catch(() => {});
    };
    const initTimer = window.setTimeout(ping, 3_000);
    const timer = window.setInterval(ping, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user?.id]);

  // SSE Realtime connection (keyed by user.id only; pauses in background tabs to free HTTP/1.1 slots)
  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;
    let source: EventSource | null = null;
    let connectTimer: number | null = null;

    const closeSource = () => {
      if (connectTimer !== null) {
        window.clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (source) {
        source.close();
        source = null;
      }
    };

    const openSource = () => {
      if (source || (typeof document !== "undefined" && document.visibilityState === "hidden")) {
        return;
      }
      const es = new EventSource("/api/realtime/stream");
      source = es;

      es.addEventListener("notification", () => {
        setUnreadNotifications((c) => c + 1);
      });

      es.addEventListener("message", (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data);
          setUnreadMessages((c) => c + 1);
          messageListenersRef.current.forEach((cb) => cb(data));
        } catch {
          // ignore parse error
        }
      });

      const directTypes = ["typing", "read_receipt", "message_reaction"] as const;
      directTypes.forEach((evtType) => {
        es.addEventListener(evtType, (evt) => {
          try {
            const payload = JSON.parse((evt as MessageEvent).data);
            directEventListenersRef.current.forEach((cb) =>
              cb({ type: evtType, payload })
            );
          } catch {
            // ignore parse error
          }
        });
      });

      es.addEventListener("call_signal", (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data);
          callSignalListenersRef.current.forEach((cb) => cb(payload));
        } catch {
          // ignore parse error
        }
      });

      es.addEventListener("live_signal", (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data);
          liveSignalListenersRef.current.forEach((cb) => cb(payload));
        } catch {
          // ignore parse error
        }
      });
    };

    // Delay initial SSE connection slightly so critical page APIs finish first
    connectTimer = window.setTimeout(openSource, 1200);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        // Keep SSE alive while actively broadcasting live or in a WebRTC call
        if (
          liveSignalListenersRef.current.size === 0 &&
          callSignalListenersRef.current.size === 0
        ) {
          closeSource();
        }
      } else {
        openSource();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      closeSource();
    };
  }, [user?.id]);

  const setTheme = useCallback(
    (next: "light" | "dark") => {
      prefWriteSeqRef.current += 1;
      applyTheme(next);
      setUser((prev) => (prev ? { ...prev, themePreference: next } : prev));
      if (user) {
        fetch("/api/users/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ themePreference: next }),
          keepalive: true,
        }).catch(() => {});
      }
    },
    [applyTheme, user]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "light" ? "dark" : "light");
  }, [theme, setTheme]);

  const setLocale = useCallback(
    (next: Locale) => {
      prefWriteSeqRef.current += 1;
      applyLocale(next, next);
      if (user) {
        setUser((prev) => (prev ? { ...prev, languagePreference: next } : prev));
        fetch("/api/users/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ languagePreference: next }),
          keepalive: true,
        }).catch(() => {});
      }
    },
    [applyLocale, user]
  );

  const setLanguageCode = useCallback(
    (code: string) => {
      prefWriteSeqRef.current += 1;
      const langItem = findOfficialLanguage(code);
      applyLocale(langItem.appLocale, langItem.code);
      if (user) {
        setUser((prev) => (prev ? { ...prev, languagePreference: langItem.code } : prev));
        fetch("/api/users/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ languagePreference: langItem.code }),
          keepalive: true,
        }).catch(() => {});
      }
    },
    [applyLocale, user]
  );

  const t = useMemo(() => getMessages(locale), [locale]);

  const toggleDrawer = useCallback(
    (drawer: "search" | "notifications") => {
      if (drawer === "notifications" && !user) {
        router.push("/login");
        return;
      }
      setActiveDrawer((prev) => (prev === drawer ? null : drawer));
    },
    [user, router]
  );

  const openCreateModal = useCallback(
    (mode: "post" | "reel" | "story" | "live" = "post") => {
      if (!user) {
        router.push("/login");
        return;
      }
      setCreateModalMode(mode);
      setCreateModalOpen(true);
      try {
        sessionStorage.setItem(
          "ig-open-create-modal",
          JSON.stringify({ mode, pathname: window.location.pathname })
        );
      } catch {
        // ignore storage errors
      }
    },
    [user, router]
  );

  const closeCreateModal = useCallback(() => {
    setCreateModalOpen(false);
    try {
      sessionStorage.removeItem("ig-open-create-modal");
    } catch {
      // ignore storage errors
    }
  }, []);

  const openPostModal = useCallback(
    (
      postId: string,
      options?: { commentsOnly?: boolean; highlightCommentId?: string | null }
    ) => {
      if (!user) {
        router.push("/login");
        return;
      }
      const nextHighlight = options?.highlightCommentId ?? null;
      setPostModalCommentsOnly(Boolean(options?.commentsOnly));
      setPostModalHighlightCommentId(nextHighlight);
      setActivePostModalId(postId);
      try {
        sessionStorage.setItem(
          "ig-open-post-modal",
          JSON.stringify({
            postId,
            commentsOnly: Boolean(options?.commentsOnly),
            highlightCommentId: nextHighlight,
            pathname: window.location.pathname,
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    [user, router]
  );

  const closePostModal = useCallback(() => {
    setActivePostModalId(null);
    setPostModalCommentsOnly(false);
    setPostModalHighlightCommentId(null);
    try {
      sessionStorage.removeItem("ig-open-post-modal");
    } catch {
      // ignore storage errors
    }
  }, []);

  const openShareModal = useCallback(
    (post: PostDTO) => {
      if (!user) {
        router.push("/login");
        return;
      }
      setSharePostTarget(post);
    },
    [user, router]
  );

  const closeShareModal = useCallback(() => {
    setSharePostTarget(null);
  }, []);

  const bumpFeedVersion = useCallback(() => {
    setFeedVersion((v) => v + 1);
  }, []);

  const bumpStoryVersion = useCallback(() => {
    setStoryVersion((v) => v + 1);
  }, []);

  const switchAccount = useCallback(
    async (username: string) => {
      const res = await fetch("/api/auth/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      if (res.ok) {
        await refreshMe();
        setFeedVersion((v) => v + 1);
        setStoryVersion((v) => v + 1);
        setActiveDrawer(null);
        router.refresh();
      }
    },
    [refreshMe, router]
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setUnreadNotifications(0);
    setUnreadMessages(0);
    setActiveDrawer(null);
    router.push("/login");
  }, [router]);

  const subscribeRealtimeMessage = useCallback(
    (cb: (data: { conversationId: string; message: MessageDTO }) => void) => {
      messageListenersRef.current.add(cb);
      return () => {
        messageListenersRef.current.delete(cb);
      };
    },
    []
  );

  const subscribeRealtimeDirectEvent = useCallback(
    (
      cb: (evt: {
        type: "typing" | "read_receipt" | "message_reaction";
        payload: Record<string, unknown>;
      }) => void
    ) => {
      directEventListenersRef.current.add(cb);
      return () => {
        directEventListenersRef.current.delete(cb);
      };
    },
    []
  );

  const subscribeRealtimeCallSignal = useCallback(
    (cb: (payload: Record<string, unknown>) => void) => {
      callSignalListenersRef.current.add(cb);
      return () => {
        callSignalListenersRef.current.delete(cb);
      };
    },
    []
  );

  const subscribeRealtimeLiveSignal = useCallback(
    (cb: (payload: Record<string, unknown>) => void) => {
      liveSignalListenersRef.current.add(cb);
      return () => {
        liveSignalListenersRef.current.delete(cb);
      };
    },
    []
  );

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        isIOS,
        theme,
        toggleTheme,
        setTheme,
        locale,
        setLocale,
        languageCode,
        setLanguageCode,
        t,
        unreadNotifications,
        setUnreadNotifications,
        unreadMessages,
        setUnreadMessages,
        activeDrawer,
        setActiveDrawer,
        toggleDrawer,
        createModalOpen,
        createModalMode,
        openCreateModal,
        closeCreateModal,
        activePostModalId,
        postModalCommentsOnly,
        postModalHighlightCommentId,
        openPostModal,
        closePostModal,
        sharePostTarget,
        openShareModal,
        closeShareModal,
        feedVersion,
        bumpFeedVersion,
        storyVersion,
        bumpStoryVersion,
        refreshMe,
        switchAccount,
        logout,
        subscribeRealtimeMessage,
        subscribeRealtimeDirectEvent,
        subscribeRealtimeCallSignal,
        subscribeRealtimeLiveSignal,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
