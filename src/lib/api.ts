// UniLife API client — talks to the Laravel backend with a Sanctum bearer token.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File as ExpoFile } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import * as FileSystem from 'expo-file-system/legacy';

// Point this at wherever the Laravel app is reachable. On a real device use the
// tunnel/LAN URL, not localhost (localhost = the phone itself).
export const API_BASE = 'https://unilife.co.ke';

const TOKEN_KEY = 'unilife.token';
const NATIVE_TOKEN_FILE = `${FileSystem.documentDirectory}unilife.auth-token`;
let cachedToken: string | null = null;

async function persistTokenForNative(token: string | null) {
  try {
    if (token) await FileSystem.writeAsStringAsync(NATIVE_TOKEN_FILE, token);
    else await FileSystem.deleteAsync(NATIVE_TOKEN_FILE, { idempotent: true });
  } catch {}
}

export async function getToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  cachedToken = await AsyncStorage.getItem(TOKEN_KEY);
  if (cachedToken) void persistTokenForNative(cachedToken);
  return cachedToken;
}

export async function setToken(token: string | null) {
  cachedToken = token;
  if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_KEY);
  await persistTokenForNative(token);
}

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  constructor(status: number, body: any) {
    super(body?.message ?? `Request failed (${status})`);
    this.status = status;
    this.errors = body?.errors;
  }
  firstError(): string {
    const first = this.errors && Object.values(this.errors)[0];
    return (first && first[0]) || this.message;
  }
}

async function request<T = any>(method: string, path: string, body?: any, isForm = false): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: any;
  if (isForm && body instanceof FormData) {
    payload = body; // let fetch set multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => request<T>('GET', path),
  post: <T = any>(path: string, body?: any) => request<T>('POST', path, body),
  postForm: <T = any>(path: string, body: FormData) => request<T>('POST', path, body, true),
  patch: <T = any>(path: string, body?: any) => request<T>('PATCH', path, body),
  del: <T = any>(path: string) => request<T>('DELETE', path),
};

// Resolve a server media path (/storage/…) or absolute URL to a fetchable URI.
export function mediaUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  return path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

// Multipart chat upload — uses expo-file-system's uploadAsync rather than
// fetch+FormData: it's the battle-tested RN path, handles file:// and
// content:// URIs, and doesn't hit the fetch/FormData quirks on the New
// Architecture that surface as "Network request failed".
export async function apiUpload(
  path: string,
  file: { uri: string; name: string; type: string },
  fields: Record<string, any> = {},
): Promise<any> {
  return apiUploadField(path, file, 'attach', fields);
}

// Same upload path as apiUpload but with a caller-chosen multipart field name
// (e.g. 'cover_image', 'images[]') so create forms can ship one photo.
export async function apiUploadField(
  path: string,
  file: { uri: string; name: string; type: string },
  fieldName: string,
  fields: Record<string, any> = {},
  method: 'POST' | 'PUT' | 'PATCH' = 'POST',
): Promise<any> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const parameters: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== '') parameters[k] = String(v);
  }
  let res;
  try {
    res = await FileSystem.uploadAsync(`${API_BASE}/api${path}`, file.uri, {
      httpMethod: method,
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName,
      mimeType: file.type,
      parameters,
      headers,
    });
  } catch {
    throw new ApiError(0, { message: 'Network error — check your connection.' });
  }
  const data = (() => { try { return JSON.parse(res.body); } catch { return {}; } })();
  if (res.status < 200 || res.status >= 300) throw new ApiError(res.status, data);
  return data;
}


// Multi-file multipart upload for event/listing galleries. Expo's fetch
// multipart path expects real File/Blob objects rather than React Native's
// legacy `{ uri, name, type }` objects; scalars are appended directly and
// arrays as PHP-style `name[]`.
export async function apiUploadFiles(
  path: string,
  files: { field: string; file: { uri: string; name: string; type: string } }[],
  fields: Record<string, any> = {},
): Promise<any> {
  const token = await getToken();
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach(v => form.append(`${key}[]`, String(v)));
    else form.append(key, String(value));
  }
  for (const item of files) {
    form.append(item.field, new ExpoFile(item.file.uri) as any);
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await expoFetch(`${API_BASE}/api${path}`, { method: 'POST', headers, body: form });
  } catch {
    throw new ApiError(0, { message: 'Network error — check your connection.' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// Fetch a view-once attachment exactly once (server marks it consumed) and
// return a local file URI the image/audio/video components can play.
export async function fetchViewOnce(messageId: number): Promise<string> {
  const token = await getToken();
  const res = await fetch(`${API_BASE}/api/chat/media/${messageId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(res.status, { message: res.status === 410 ? 'Already viewed' : 'Could not open' });
  }
  const blob = await res.blob();
  const ext = (res.headers.get('Content-Type') ?? 'application/octet-stream')
    .split('/')[1]?.split(';')[0]?.replace('jpeg', 'jpg').replace('quicktime', 'mov') ?? 'bin';
  const path = `${FileSystem.cacheDirectory}vo-${messageId}.${ext}`;
  const b64 = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve((fr.result as string).split(',')[1]);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
  await FileSystem.writeAsStringAsync(path, b64, { encoding: 'base64' });
  return path;
}
