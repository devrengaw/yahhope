import { supabase } from './supabase';
import { isNative } from './capacitor';
import { detectDevicePlatform, isStandaloneMode } from './pwaInstall';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

export interface WebPushCapabilities {
  isSupported: boolean;
  hasVapidKey: boolean;
  isStandalone: boolean;
  requiresIosHomeScreen: boolean;
}

export function getWebPushCapabilities(): WebPushCapabilities {
  if (typeof window === 'undefined' || isNative) {
    return {
      isSupported: false,
      hasVapidKey: Boolean(VAPID_PUBLIC_KEY),
      isStandalone: isStandaloneMode(),
      requiresIosHomeScreen: false,
    };
  }

  const device = detectDevicePlatform();
  const isStandalone = isStandaloneMode();
  const requiresIosHomeScreen = device.isIOS && !isStandalone;
  const isSupported =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  return {
    isSupported,
    hasVapidKey: Boolean(VAPID_PUBLIC_KEY),
    isStandalone,
    requiresIosHomeScreen,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!existing) {
    await navigator.serviceWorker.register('/sw.js');
  }
  return navigator.serviceWorker.ready;
}

export async function getExistingWebPushSubscription(): Promise<PushSubscription | null> {
  const caps = getWebPushCapabilities();
  if (!caps.isSupported) return null;

  try {
    const registration = await getServiceWorkerRegistration();
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToWebPush(userId?: string): Promise<{
  ok: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  reason?: 'unsupported' | 'ios_install_required' | 'missing_vapid_key' | 'denied' | 'error';
}> {
  const caps = getWebPushCapabilities();

  if (caps.requiresIosHomeScreen) {
    return { ok: false, permission: 'default', subscribed: false, reason: 'ios_install_required' };
  }

  if (!caps.isSupported) {
    return { ok: false, permission: 'denied', subscribed: false, reason: 'unsupported' };
  }

  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, permission, subscribed: false, reason: 'denied' };
  }

  if (!VAPID_PUBLIC_KEY) {
    console.warn('VITE_VAPID_PUBLIC_KEY não configurada. Permissão concedida apenas para notificações locais.');
    return { ok: true, permission, subscribed: false, reason: 'missing_vapid_key' };
  }

  try {
    const registration = await getServiceWorkerRegistration();
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    await saveWebPushSubscription(subscription, userId);

    return { ok: true, permission, subscribed: true };
  } catch (err) {
    console.error('Erro ao registrar Web Push:', err);
    return { ok: false, permission, subscribed: false, reason: 'error' };
  }
}

export async function saveWebPushSubscription(
  subscription: PushSubscription,
  userId?: string
): Promise<void> {
  const json = subscription.toJSON();
  const endpoint = subscription.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!endpoint || !p256dh || !auth) return;

  let resolvedUserId = userId;
  if (!resolvedUserId) {
    const { data: authData } = await supabase.auth.getUser();
    resolvedUserId = authData.user?.id;
  }

  if (!resolvedUserId) {
    return;
  }

  const device = detectDevicePlatform();
  const platform = device.isIOS
    ? 'ios-pwa'
    : device.isAndroid
      ? 'android-pwa'
      : 'web';

  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        user_id: resolvedUserId || null,
        endpoint,
        p256dh,
        auth,
        platform,
        user_agent: navigator.userAgent.slice(0, 500),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' }
    );

  if (error) {
    console.warn('Não foi possível salvar subscription de push no Supabase:', error.message);
  }
}

export async function unsubscribeFromWebPush(): Promise<boolean> {
  try {
    const subscription = await getExistingWebPushSubscription();
    if (!subscription) return true;

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();

    if (endpoint) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    }
    return true;
  } catch (err) {
    console.error('Erro ao cancelar Web Push:', err);
    return false;
  }
}

export type PushSegment = 'all' | 'supporters' | 'sponsors';

export interface WebPushStats {
  success: boolean;
  totalDevices: number;
  uniqueUsers: number;
  byPlatform: {
    ios: number;
    android: number;
    web: number;
  };
  vapidConfigured: boolean;
}

export async function sendWebPushNotification(params: {
  title: string;
  body: string;
  url?: string;
  image?: string;
  tag?: string;
  userIds?: string[];
  broadcast?: boolean;
  segment?: PushSegment;
  childId?: string;
}) {
  return supabase.functions.invoke('send-web-push', {
    body: {
      action: 'send',
      ...params,
    },
  });
}

export async function getWebPushStats() {
  return supabase.functions.invoke<WebPushStats>('send-web-push', {
    body: {
      action: 'stats',
    },
  });
}

export async function processScheduledPushNotifications() {
  return supabase.functions.invoke<{ success: boolean; processed: number; sent: number; error?: string }>(
    'send-web-push',
    {
      body: {
        action: 'process_scheduled',
      },
    }
  );
}
