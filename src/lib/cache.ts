// Stale-while-revalidate cache for GET endpoints, backed by AsyncStorage.
// Screens render cached data instantly, then revalidate in the background.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';

const PREFIX = 'unilife.cache.';

type Entry<T> = { data: T; ts: number };

export async function cacheRead<T>(key: string): Promise<Entry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Entry<T>) : null;
  } catch {
    return null;
  }
}

export async function cacheWrite(key: string, data: any): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify({ data, ts: Date.now() }));
  } catch {}
}

export async function cacheDelete(key: string): Promise<void> {
  try { await AsyncStorage.removeItem(PREFIX + key); } catch {}
}

// Prune entries older than `maxAgeMs` — call occasionally (e.g. app start).
export async function cachePrune(maxAgeMs = 7 * 24 * 3600 * 1000): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const stale = keys.filter(k => k.startsWith(PREFIX));
    const pairs = await AsyncStorage.multiGet(stale);
    const now = Date.now();
    const remove = pairs.filter(([, v]) => {
      try { return now - (JSON.parse(v!).ts ?? 0) > maxAgeMs; } catch { return true; }
    }).map(([k]) => k!);
    if (remove.length) await AsyncStorage.multiRemove(remove);
  } catch {}
}

export type CachedResource<T> = {
  data: T | null;
  /** True while the first paint is still waiting on cache/network. */
  loading: boolean;
  /** True when we're showing cached data but the refresh failed. */
  stale: boolean;
  /** True when the server says the resource is gone (404) and no cache exists. */
  gone: boolean;
  /** True when a cached copy exists but the server returned 404 — show "may be removed". */
  deletedRemote: boolean;
  setData: (v: T | null | ((p: T | null) => T | null)) => void;
  reload: () => Promise<void>;
};

/**
 * Fetch a single API resource with stale-while-revalidate caching.
 * Cached data renders immediately; the network result replaces it.
 * A 404 marks `gone` (no cache) or `deletedRemote` (had cache) instead of crashing.
 */
export function useCachedResource<T = any>(path: string | null): CachedResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const [gone, setGone] = useState(false);
  const [deletedRemote, setDeletedRemote] = useState(false);

  const load = useCallback(async () => {
    if (!path) { setLoading(false); return; }
    const entry = await cacheRead<T>(path);
    let hadCache = false;
    if (entry) {
      hadCache = true;
      setData(entry.data);
      setLoading(false);
      setGone(false);
    }
    try {
      const fresh = await api.get<T>(path);
      await cacheWrite(path, fresh);
      setData(fresh);
      setStale(false);
      setGone(false);
      setDeletedRemote(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        if (hadCache) setDeletedRemote(true);
        else setGone(true);
      } else if (!hadCache) {
        setGone(true); // unreachable + no cache → treat like unavailable
      } else {
        setStale(true);
      }
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  return { data, loading, stale, gone, deletedRemote, setData, reload: load };
}
