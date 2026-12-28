import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "ig_cache_v1:";

export async function getLocalCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: T; ts: number };
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export async function setLocalCache<T>(key: string, data: T): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${PREFIX}${key}`,
      JSON.stringify({ data, ts: Date.now() })
    );
  } catch {
    // ignore storage quota errors
  }
}
