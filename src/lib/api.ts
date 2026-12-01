// UniLife API client — talks to the Laravel backend with a Sanctum bearer token.
import AsyncStorage from '@react-native-async-storage/async-storage';

// Point this at wherever the Laravel app is reachable. On a real device use the
// tunnel/LAN URL, not localhost (localhost = the phone itself).
export const API_BASE = 'https://moderate-suburban-according-paragraphs.trycloudflare.com';

const TOKEN_KEY = 'unilife.token';
let cachedToken: string | null = null;

export async function getToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  cachedToken = await AsyncStorage.getItem(TOKEN_KEY);
  return cachedToken;
}

export async function setToken(token: string | null) {
  cachedToken = token;
  if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_KEY);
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
