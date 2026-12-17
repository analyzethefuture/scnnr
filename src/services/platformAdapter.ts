export type RuntimePlatform = 'web' | 'ios' | 'android';

interface CapacitorWindow extends Window {
  Capacitor?: {
    getPlatform?: () => string;
    isNativePlatform?: () => boolean;
  };
}

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'web';
  const cap = (window as CapacitorWindow).Capacitor;
  if (cap?.isNativePlatform?.()) {
    const p = cap.getPlatform?.();
    if (p === 'ios') return 'ios';
    if (p === 'android') return 'android';
  }
  return 'web';
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || detectRuntimePlatform() !== 'web';
}

export function supportsDesktopCompanionAutomation(): boolean {
  return detectRuntimePlatform() === 'web';
}

export async function shareSummaryText(title: string, text: string, url?: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(`${title}\n${text}${url ? `\n${url}` : ''}`);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requestExpirationNotification(title: string, body: string): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') {
    new Notification(title, { body, icon: '/pwa-192x192.png' });
    return true;
  }
  if (Notification.permission !== 'denied') {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
      return true;
    }
  }
  return false;
}
