import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';

const PREFIX = 'chatdraft:';

// Persists the composer text locally per chat, so leaving and returning
// restores the draft. Skipped while `editing` so message edits don't
// clobber a saved draft; call `restore()` after cancelling an edit.
export function useChatDraft(
  id: string,
  body: string,
  setBody: Dispatch<SetStateAction<string>>,
  editing: unknown,
) {
  const key = PREFIX + id;

  const restore = useCallback(() => {
    AsyncStorage.getItem(key)
      .then((v) => setBody(v ?? ''))
      .catch(() => {});
  }, [key, setBody]);

  useEffect(() => { restore(); }, [restore]);

  useEffect(() => {
    if (editing) return;
    const t = setTimeout(() => {
      if (body.trim()) AsyncStorage.setItem(key, body).catch(() => {});
      else AsyncStorage.removeItem(key).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [body, editing, key]);

  return restore;
}
