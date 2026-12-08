// Tiny event bus for foreground chat notifications. Keeping it separate from
// notifications.ts lets the root layout track the current route without pulling
// Expo notification APIs into every screen.
export type InAppMessage = {
  key: string;
  chatId: string;
  senderName: string;
  body: string;
  avatarUrl?: string;
};

type Listener = (message: InAppMessage) => void;

const listeners = new Set<Listener>();
let activePathname = '';

export function setActivePathname(pathname: string) {
  activePathname = pathname;
}

export function isSameChatActive(chatId: string | number): boolean {
  const match = activePathname.match(/^\/chat\/([^/?]+)/);
  return !!match && decodeURIComponent(match[1]) === String(chatId);
}

export function presentInAppMessage(message: InAppMessage): boolean {
  if (isSameChatActive(message.chatId)) return false;
  listeners.forEach((listener) => listener(message));
  return listeners.size > 0;
}

export function subscribeToInAppMessages(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
