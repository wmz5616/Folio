import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publishedPostWhere } from "@/lib/post-visibility";

export interface PoiPlace {
  id: string;
  name: string;
  subtitle: string;
  fullLabel: string;
  lat?: number;
  lon?: number;
  category?: string;
}

interface CacheEntry {
  places: PoiPlace[];
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const poiCache = new Map<string, CacheEntry>();

function getCached(key: string): PoiPlace[] | null {
  const hit = poiCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    poiCache.delete(key);
    return null;
  }
  return hit.places;
}

function setCached(key: string, places: PoiPlace[]) {
  if (poiCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = poiCache.keys().next().value;
    if (oldest) poiCache.delete(oldest);
  }
  poiCache.set(key, { places, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 4500
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface NominatimItem {
  place_id?: number | string;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    suburb?: string;
    state?: string;
    country?: string;
  };
}

function normalizeNominatim(item: NominatimItem): PoiPlace | null {
  const rawDisplay = (item.display_name || "").trim();
  const parts = rawDisplay
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const name = (item.name || parts[0] || "").trim();
  if (!name) return null;
  const addr = item.address || {};
  const city = addr.city || addr.town || addr.village || addr.state || "";
  const country = addr.country || "";
  const subtitleParts = [city, country].filter(
    (s) => Boolean(s) && s.toLowerCase() !== name.toLowerCase()
  );
  const subtitle =
    subtitleParts.length > 0
      ? subtitleParts.join(", ")
      : parts.slice(1, 3).join(", ");
  const fullLabel = subtitle ? `${name}, ${subtitle}` : name;
  return {
    id: `nom-${item.place_id ?? fullLabel}`,
    name,
    subtitle,
    fullLabel,
    lat: item.lat ? Number(item.lat) : undefined,
    lon: item.lon ? Number(item.lon) : undefined,
    category: item.type,
  };
}

async function searchNominatim(q: string, lang: string): Promise<PoiPlace[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&q=${encodeURIComponent(
    q
  )}`;
  const data = await fetchJsonWithTimeout<NominatimItem[]>(url, {
    "User-Agent": "FolioSocialApp/1.0 (https://github.com/folio)",
    "Accept-Language": lang || "zh-CN,en;q=0.8",
  });
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: PoiPlace[] = [];
  for (const item of data) {
    const p = normalizeNominatim(item);
    if (!p) continue;
    const key = p.fullLabel.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

async function reverseNominatim(
  lat: number,
  lon: number,
  lang: string
): Promise<PoiPlace[]> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(
    String(lat)
  )}&lon=${encodeURIComponent(String(lon))}`;
  const item = await fetchJsonWithTimeout<NominatimItem>(url, {
    "User-Agent": "FolioSocialApp/1.0 (https://github.com/folio)",
    "Accept-Language": lang || "zh-CN,en;q=0.8",
  });
  if (!item) return [];
  const p = normalizeNominatim(item);
  return p ? [p] : [];
}

interface PhotonResponse {
  features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: {
      osm_id?: number;
      name?: string;
      city?: string;
      state?: string;
      country?: string;
      osm_value?: string;
    };
  }>;
}

async function searchPhoton(q: string): Promise<PoiPlace[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8`;
  const data = await fetchJsonWithTimeout<PhotonResponse>(url, {
    "User-Agent": "FolioSocialApp/1.0",
  });
  if (!data?.features || !Array.isArray(data.features)) return [];
  const seen = new Set<string>();
  const out: PoiPlace[] = [];
  for (const f of data.features) {
    const props = f.properties || {};
    const name = (props.name || props.city || "").trim();
    if (!name) continue;
    const subtitleParts = [props.city, props.state, props.country].filter(
      (s): s is string => typeof s === "string" && s.length > 0 && s.toLowerCase() !== name.toLowerCase()
    );
    const subtitle = Array.from(new Set(subtitleParts)).slice(0, 2).join(", ");
    const fullLabel = subtitle ? `${name}, ${subtitle}` : name;
    const key = fullLabel.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `pho-${props.osm_id ?? fullLabel}`,
      name,
      subtitle,
      fullLabel,
      lon: f.geometry?.coordinates?.[0],
      lat: f.geometry?.coordinates?.[1],
      category: props.osm_value,
    });
  }
  return out;
}

const FALLBACK_POPULAR: PoiPlace[] = [
  { id: "pop-seoul", name: "Seoul", subtitle: "South Korea", fullLabel: "Seoul, South Korea" },
  { id: "pop-tokyo", name: "Shibuya, Tokyo", subtitle: "Japan", fullLabel: "Shibuya, Tokyo, Japan" },
  { id: "pop-shanghai", name: "The Bund, Shanghai", subtitle: "China", fullLabel: "The Bund, Shanghai, China" },
  { id: "pop-paris", name: "Paris", subtitle: "France", fullLabel: "Paris, France" },
  { id: "pop-nyc", name: "SoHo, New York", subtitle: "United States", fullLabel: "SoHo, New York, United States" },
];

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const lang = (searchParams.get("lang") || "zh-CN").trim();
    const latRaw = searchParams.get("lat");
    const lonRaw = searchParams.get("lon");

    // Reverse geocoding when GPS coordinates are provided without text query
    if (!q && latRaw && lonRaw) {
      const lat = Number(latRaw);
      const lon = Number(lonRaw);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const cacheKey = `rev:${lat.toFixed(3)},${lon.toFixed(3)}:${lang}`;
        const cached = getCached(cacheKey);
        if (cached) return NextResponse.json({ places: cached });
        const places = await reverseNominatim(lat, lon, lang);
        setCached(cacheKey, places);
        return NextResponse.json({ places });
      }
    }

    // Empty query: popular DB locations + curated iconic landmarks
    if (!q) {
      try {
        const recentPosts = await prisma.post.findMany({
          where: {
            AND: [publishedPostWhere(), { location: { not: null } }],
          },
          orderBy: { createdAt: "desc" },
          take: 40,
          select: { location: true },
        });
        const counts = new Map<string, number>();
        for (const p of recentPosts) {
          const loc = (p.location || "").trim();
          if (!loc) continue;
          counts.set(loc, (counts.get(loc) || 0) + 1);
        }
        const dbPlaces: PoiPlace[] = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([loc]) => {
            const parts = loc.split(",").map((s) => s.trim());
            return {
              id: `db-${loc}`,
              name: parts[0] || loc,
              subtitle: parts.slice(1).join(", "),
              fullLabel: loc,
            };
          });
        const merged = [...dbPlaces];
        for (const f of FALLBACK_POPULAR) {
          if (merged.length >= 6) break;
          if (!merged.some((m) => m.fullLabel.toLowerCase() === f.fullLabel.toLowerCase())) {
            merged.push(f);
          }
        }
        return NextResponse.json({ places: merged });
      } catch {
        return NextResponse.json({ places: FALLBACK_POPULAR });
      }
    }

    const cacheKey = `q:${q.toLowerCase()}:${lang}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return NextResponse.json({ places: cached });
    }

    let places = await searchNominatim(q, lang);
    if (places.length === 0) {
      places = await searchPhoton(q);
    }
    if (places.length > 0) {
      setCached(cacheKey, places);
    }
    return NextResponse.json({ places });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
