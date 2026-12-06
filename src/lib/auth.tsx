import React, { createContext, useContext, useEffect, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { api, API_BASE, ApiError, getToken, setToken } from './api';
import { registerForPush } from './push';

export interface User {
  id: number;
  name: string;
  username: string | null;
  email: string;
  email_verified: boolean;
  avatar: string | null;
  bio: string | null;
  course: string | null;
  year_of_study: number | null;
  university: { id: number; name: string; short_name: string } | null;
  county: { id: number; name: string } | null;
  profile_visibility: string | null;
  story_privacy: string | null;
  role: string | null;
}

interface AuthState {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, any>) => Promise<void>;
  googleLogin: () => Promise<'new' | 'ok' | 'cancel'>;
  appleLogin: () => Promise<'new' | 'ok' | 'cancel'>;
  logout: () => Promise<void>;
  refresh: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState>(null as any);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = async (): Promise<boolean> => {
    try {
      setUser(await api.get<User>('/me'));
      return true;
    } catch (e) {
      // Only a definitive auth rejection ends the session — a flaky network
      // or server hiccup must not wipe a valid token.
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        await setToken(null);
        setUser(null);
      }
      return false;
    }
  };

  useEffect(() => {
    (async () => {
      if (await getToken()) {
        // Cold start on bad connectivity: give /me one retry before
        // deciding there's no session. A non-auth failure keeps the token.
        if (!(await refresh())) {
          await new Promise((r) => setTimeout(r, 2500));
          await refresh();
        }
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (user) registerForPush();
  }, [user]);

  const login = async (email: string, password: string) => {
    const res = await api.post('/login', { email, password });
    await setToken(res.token);
    setUser(res.user);
  };

  const register = async (data: Record<string, any>) => {
    const res = await api.post('/register', data);
    await setToken(res.token);
    setUser(res.user);
  };

  // Opens the web Google OAuth flow in an in-app browser; the backend
  // redirects back to the app with a token. The return URL is
  // exp://…/--/auth inside Expo Go and unilife://auth in a real build.
  const googleLogin = async (): Promise<'new' | 'ok' | 'cancel'> => {
    const returnUrl = Linking.createURL('auth');
    const res = await WebBrowser.openAuthSessionAsync(
      `${API_BASE}/auth/google?mobile=1&return=${encodeURIComponent(returnUrl)}`,
      returnUrl
    );
    if (res.type !== 'success') return 'cancel';
    const url = new URL(res.url);
    const token = url.searchParams.get('token');
    if (!token) return 'cancel';
    await setToken(token);
    await refresh();
    return url.searchParams.get('new') ? 'new' : 'ok';
  };

  // Same backend-OAuth handoff as googleLogin, against /auth/apple.
  const appleLogin = async (): Promise<'new' | 'ok' | 'cancel'> => {
    const returnUrl = Linking.createURL('auth');
    const res = await WebBrowser.openAuthSessionAsync(
      `${API_BASE}/auth/apple?mobile=1&return=${encodeURIComponent(returnUrl)}`,
      returnUrl
    );
    if (res.type !== 'success') return 'cancel';
    const url = new URL(res.url);
    if (url.searchParams.get('error')) return 'cancel';
    const token = url.searchParams.get('token');
    if (!token) return 'cancel';
    await setToken(token);
    await refresh();
    return url.searchParams.get('new') ? 'new' : 'ok';
  };

  const logout = async () => {
    try { await api.post('/logout'); } catch {}
    await setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, ready, login, register, googleLogin, appleLogin, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}
