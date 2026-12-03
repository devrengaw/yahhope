import { isNative } from './capacitor';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

type Listener = () => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNative) return true;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mediaStandalone || iosStandalone);
}

export function detectDevicePlatform(): {
  isIOS: boolean;
  isAndroid: boolean;
  isSafari: boolean;
  isInAppBrowser: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isSafari: false, isInAppBrowser: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /Instagram|FBAN|FBAV|WhatsApp|Line\/|MicroMessenger/i.test(ua);
  const isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) && !isInAppBrowser;

  return { isIOS, isAndroid, isSafari, isInAppBrowser };
}

export function initPwaInstallListener() {
  if (initialized || typeof window === 'undefined' || isNative) return;
  initialized = true;

  installed = isStandaloneMode();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });

  // Register minimal service worker for PWA installability on Android/Chrome
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
    });
  }
}

export function getPwaInstallState() {
  return {
    canPromptInstall: Boolean(deferredPrompt),
    isInstalled: installed || isStandaloneMode(),
  };
}

export function subscribePwaInstall(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerNativeInstallPrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  try {
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') {
      installed = true;
    }
    notify();
    return outcome;
  } catch {
    return 'unavailable';
  }
}
