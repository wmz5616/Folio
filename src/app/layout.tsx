import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { AppProvider } from "@/context/AppContext";
import { DEFAULT_LOCALE, isValidLocale, type Locale } from "@/i18n";
import { findOfficialLanguage } from "@/lib/settings-catalog";
import PwaRegister from "@/components/PwaRegister";
import { LaunchSplash } from "@/components/common/LaunchSplash";
import "./globals.css";

export const metadata: Metadata = {
  title: "Folio",
  description: "Share photos, stories, reels, and messages with friends.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/web-logo.png?v=2",
    shortcut: "/icons/web-logo.png?v=2",
    apple: "/icons/apple-touch-icon.png?v=2",
  },
  appleWebApp: {
    capable: true,
    title: "Folio",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1014" },
  ],
};

const PLATFORM_INIT_SCRIPT = `(function(){try{var p=new URLSearchParams(location.search);var o=p.get('platform')||(p.get('ios')==='1'?'ios':null);if(o==='auto'){localStorage.removeItem('ig-platform-override');sessionStorage.removeItem('ig-platform-override');document.cookie='ig_platform=; path=/; max-age=0; SameSite=Lax';o=null;}else if(o==='ios'||o==='web'){localStorage.setItem('ig-platform-override',o);document.cookie='ig_platform='+o+'; path=/; max-age=31536000; SameSite=Lax';}else{o=localStorage.getItem('ig-platform-override')||sessionStorage.getItem('ig-platform-override');}var isLiquid=o==='ios'||(o!=='web'&&(/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)));document.documentElement.setAttribute('data-platform',isLiquid?'ios':'web');var th=localStorage.getItem('ig-theme');if(th==='light'||th==='dark'){document.documentElement.setAttribute('data-theme',th);}else if(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.setAttribute('data-theme','dark');}else{document.documentElement.setAttribute('data-theme','light');}var lc=localStorage.getItem('ig-language-code');if(lc){document.documentElement.lang=lc;}var rm=localStorage.getItem('ig-reduce-motion');if(rm==='1'){document.documentElement.setAttribute('data-reduce-motion','true');}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);

  const cookieTheme = cookieStore.get("ig_theme")?.value;
  const initialTheme: "light" | "dark" =
    cookieTheme === "light" || cookieTheme === "dark" ? cookieTheme : "light";

  const cookieLangCode = cookieStore.get("ig_lang")?.value;
  const cookieLocale = cookieStore.get("ig_locale")?.value;
  const rawLang =
    cookieLangCode ||
    (isValidLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);
  const langItem = findOfficialLanguage(rawLang);
  const initialLocale: Locale = langItem.appLocale;
  const initialLanguageCode = langItem.code;

  const cookiePlatform = cookieStore.get("ig_platform")?.value;
  const ua = headerStore.get("user-agent") || "";
  const isMobileUA = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
  const initialPlatform: "ios" | "web" =
    cookiePlatform === "web"
      ? "web"
      : cookiePlatform === "ios" || isMobileUA
      ? "ios"
      : "web";

  return (
    <html
      lang={initialLanguageCode}
      data-theme={initialTheme}
      data-platform={initialPlatform}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PLATFORM_INIT_SCRIPT }} />
      </head>
      <body>
        <PwaRegister />
        <AppProvider
          initialTheme={initialTheme}
          initialLocale={initialLocale}
          initialLanguageCode={initialLanguageCode}
          initialPlatform={initialPlatform}
        >
          <LaunchSplash />
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
