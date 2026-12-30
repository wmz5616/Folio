import { NextResponse } from "next/server";

export interface GifResultItem {
  id: string;
  label: string;
  url: string;
  previewUrl: string;
  source: "tenor" | "local";
}

interface LocalGifSpec {
  id: string;
  label: string;
  emoji: string;
  caption: string;
  bg1: string;
  bg2: string;
  keywords: string;
  anim: "bounce" | "pulse" | "wiggle" | "spin";
}

const LOCAL_GIF_SPECS: LocalGifSpec[] = [
  { id: "lg-party", label: "Party", emoji: "🎉", caption: "PARTY!", bg1: "#ff6b6b", bg2: "#feca57", keywords: "party celebrate happy dance 庆祝 开心 派对 撒花", anim: "bounce" },
  { id: "lg-love", label: "Love", emoji: "❤️", caption: "LOVE U", bg1: "#ff4d8d", bg2: "#ff758c", keywords: "love heart cute kiss 爱心 喜欢 爱你 么么哒", anim: "pulse" },
  { id: "lg-lol", label: "LOL", emoji: "😂", caption: "HAHAHA", bg1: "#f6d365", bg2: "#fda085", keywords: "laugh funny lol haha 哈哈 搞笑 笑死", anim: "wiggle" },
  { id: "lg-clap", label: "Bravo", emoji: "👏", caption: "BRAVO!", bg1: "#4facfe", bg2: "#00f2fe", keywords: "clap bravo applause great 鼓掌 厉害 牛", anim: "bounce" },
  { id: "lg-wow", label: "OMG", emoji: "😮", caption: "WOW!", bg1: "#a18cd1", bg2: "#fbc2eb", keywords: "wow omg surprised shocked 震惊 哇 天哪", anim: "pulse" },
  { id: "lg-fire", label: "Fire", emoji: "🔥", caption: "SO LIT", bg1: "#f83600", bg2: "#f9d423", keywords: "fire lit cool hot amazing 火 酷 绝了 炸裂", anim: "pulse" },
  { id: "lg-cat", label: "Cute Cat", emoji: "🐱", caption: "MEOW~", bg1: "#ffecd2", bg2: "#fcb69f", keywords: "cat cute meow kitty 猫 可爱 喵", anim: "wiggle" },
  { id: "lg-dog", label: "Good Boy", emoji: "🐶", caption: "WOOF!", bg1: "#fddb92", bg2: "#d1fdff", keywords: "dog puppy cute 狗 旺财 可爱", anim: "bounce" },
  { id: "lg-ok", label: "OK", emoji: "👍", caption: "NICE!", bg1: "#43e97b", bg2: "#38f9d7", keywords: "ok thumbs up yes nice good 好 棒 收到 可以", anim: "bounce" },
  { id: "lg-hi", label: "Hello", emoji: "👋", caption: "HI THERE!", bg1: "#667eea", bg2: "#764ba2", keywords: "hi hello wave hey 你好 嗨 在吗", anim: "wiggle" },
  { id: "lg-cry", label: "Sad", emoji: "😭", caption: "NOOO", bg1: "#89f7fe", bg2: "#66a6ff", keywords: "cry sad tears 哭 难过 呜呜", anim: "wiggle" },
  { id: "lg-cheers", label: "Cheers", emoji: "🥂", caption: "CHEERS!", bg1: "#f093fb", bg2: "#f5576c", keywords: "cheers drink toast wine 干杯 庆祝", anim: "bounce" },
  { id: "lg-sleep", label: "Goodnight", emoji: "🌙", caption: "GOODNIGHT", bg1: "#141e30", bg2: "#243b55", keywords: "sleep night tired moon 晚安 困 睡觉", anim: "pulse" },
  { id: "lg-coffee", label: "Coffee", emoji: "☕", caption: "COFFEE TIME", bg1: "#c79081", bg2: "#dfa579", keywords: "coffee morning work tea 咖啡 早安 打工", anim: "wiggle" },
  { id: "lg-star", label: "Sparkle", emoji: "✨", caption: "AMAZING", bg1: "#30cfd0", bg2: "#330867", keywords: "star sparkle magic shine 闪耀 绝美 星星", anim: "spin" },
  { id: "lg-cool", label: "Cool", emoji: "😎", caption: "TOO COOL", bg1: "#0f2027", bg2: "#2c5364", keywords: "cool sunglasses swag 酷 墨镜 帅", anim: "bounce" },
  { id: "lg-hug", label: "Hug", emoji: "🤗", caption: "BIG HUG", bg1: "#ff9a9e", bg2: "#fecfef", keywords: "hug warm comfort 抱抱 安慰 温暖", anim: "pulse" },
  { id: "lg-thanks", label: "Thanks", emoji: "🙏", caption: "THANK YOU", bg1: "#96fbc4", bg2: "#f9f586", keywords: "thanks thank you grateful 谢谢 感谢", anim: "bounce" },
  { id: "lg-100", label: "100%", emoji: "💯", caption: "PERFECT", bg1: "#ff0844", bg2: "#ffb199", keywords: "100 perfect score yes 满分 完美 必须的", anim: "pulse" },
  { id: "lg-rocket", label: "Let's Go", emoji: "🚀", caption: "LET'S GO!", bg1: "#3a1c71", bg2: "#d76d77", keywords: "rocket go launch fast 冲 出发 火箭", anim: "bounce" },
  { id: "lg-music", label: "Vibe", emoji: "🎵", caption: "GOOD VIBES", bg1: "#7f00ff", bg2: "#e100ff", keywords: "music song dance vibe 音乐 听歌 氛围", anim: "wiggle" },
  { id: "lg-cake", label: "Birthday", emoji: "🎂", caption: "HBD!", bg1: "#ff758c", bg2: "#ff7eb3", keywords: "birthday cake wish 生日 快乐 蛋糕", anim: "bounce" },
  { id: "lg-pizza", label: "Foodie", emoji: "🍕", caption: "YUMMY", bg1: "#f7971e", bg2: "#ffd200", keywords: "pizza food eat hungry yummy 吃 美食 饿了", anim: "wiggle" },
  { id: "lg-angry", label: "Hmph", emoji: "😤", caption: "HMPH!", bg1: "#cb2d3e", bg2: "#ef473a", keywords: "angry mad hmph 生气 气死 哼", anim: "wiggle" },
];

function getLocalResults(q: string): GifResultItem[] {
  const norm = q.trim().toLowerCase();
  const matched = norm
    ? LOCAL_GIF_SPECS.filter(
        (s) =>
          s.label.toLowerCase().includes(norm) ||
          s.caption.toLowerCase().includes(norm) ||
          s.keywords.toLowerCase().includes(norm)
      )
    : LOCAL_GIF_SPECS;

  const list = matched.length > 0 ? matched : LOCAL_GIF_SPECS.slice(0, 12);
  return list.map((s) => {
    const url = `/gifs/${s.id}.svg`;
    return {
      id: s.id,
      label: s.label,
      url,
      previewUrl: url,
      source: "local",
    };
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  const localItems = getLocalResults(q);
  const tenorKey = process.env.TENOR_API_KEY || "LIVDSRZULELA";

  // Attempt live Tenor search with a strict 2.2s timeout; always fall back cleanly to local animated cards
  const remoteItems: GifResultItem[] = [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const endpoint = q
      ? `https://g.tenor.com/v1/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(tenorKey)}&limit=12&media_filter=minimal`
      : `https://g.tenor.com/v1/trending?key=${encodeURIComponent(tenorKey)}&limit=12&media_filter=minimal`;
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          id?: string;
          content_description?: string;
          media?: Array<{
            tinygif?: { url?: string };
            gif?: { url?: string };
          }>;
        }>;
      };
      for (const item of data.results || []) {
        const mediaObj = item.media?.[0];
        const previewUrl = mediaObj?.tinygif?.url || mediaObj?.gif?.url;
        const fullUrl = mediaObj?.gif?.url || previewUrl;
        if (previewUrl && fullUrl) {
          remoteItems.push({
            id: `tenor-${item.id || remoteItems.length}`,
            label: item.content_description || q || "GIF",
            url: fullUrl,
            previewUrl,
            source: "tenor",
          });
        }
      }
    }
  } catch {
    // External GIF CDN unreachable or timed out -> local animated cards guarantee instant render
  }

  // Merge: local animated cards first if remote failed, or remote first with local appended
  const items =
    remoteItems.length > 0
      ? [...remoteItems, ...localItems.slice(0, 8)]
      : localItems;

  return NextResponse.json({ items, query: q });
}
