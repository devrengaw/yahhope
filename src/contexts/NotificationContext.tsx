import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { pushNotificationService } from '../services/pushNotifications';
import { isNative } from '../lib/capacitor';
import {
  getExistingWebPushSubscription,
  getWebPushCapabilities,
  saveWebPushSubscription,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '../lib/webPush';

export interface Notification {
  id: string;
  title: string;
  message: string;
  read: boolean;
  date: string;
  type: 'info' | 'success' | 'warning';
}

interface NotificationContextType {
  notifications: Notification[];
  sendNotification: (title: string, message: string, type?: Notification['type']) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  requestPermission: (userId?: string) => Promise<void>;
  disablePushNotifications: () => Promise<void>;
  permission: NotificationPermission;
  isNativePush: boolean;
  pushToken: string | null;
  pushSupported: boolean;
  isPushSubscribed: boolean;
  requiresIosHomeScreen: boolean;
  pushLoading: boolean;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [pushToken, setPushToken] = useState<string | null>(pushNotificationService.getToken());
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);

  const webPushCaps = getWebPushCapabilities();

  useEffect(() => {
    if ('Notification' in window) {
      setPermission(window.Notification.permission);
    }
    fetchNotifications();

    if (isNative) {
      pushNotificationService.init().then(() => {
        setPushToken(pushNotificationService.getToken());
      });
    } else {
      getExistingWebPushSubscription().then((sub) => {
        const active = Boolean(sub) && window.Notification?.permission === 'granted';
        setIsPushSubscribed(active);
        if (sub && active) {
          saveWebPushSubscription(sub);
        }
      });
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isNative && session?.user?.id && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        getExistingWebPushSubscription().then((sub) => {
          if (sub) {
            saveWebPushSubscription(sub, session.user.id);
          }
        });
      }
    });

    // Handle in-app custom push event from Capacitor
    const handlePushEvent = (e: any) => {
      const detail = e.detail;
      if (detail) {
        const newNotif: Notification = {
          id: detail.id || Math.random().toString(),
          title: detail.title || 'Notificação YAH Hope',
          message: detail.body || '',
          read: false,
          date: new Date().toISOString(),
          type: 'info'
        };
        setNotifications(prev => [newNotif, ...prev]);
      }
    };

    window.addEventListener('yah_push_received', handlePushEvent);

    // Subscribe to realtime notifications
    const channel = supabase
      .channel('public:notifications')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, payload => {
        const newRecord = payload.new;
        const newNotif: Notification = {
          id: newRecord.id,
          title: newRecord.title,
          message: newRecord.message,
          read: newRecord.read,
          date: newRecord.created_at,
          type: newRecord.type as 'info' | 'success' | 'warning'
        };
        setNotifications(prev => [newNotif, ...prev]);

        // Browser push if on web
        if (!isNative && 'Notification' in window && window.Notification.permission === 'granted') {
          new window.Notification(newRecord.title, {
            body: newRecord.message,
            icon: '/icone.png',
          });
        }
      })
      .subscribe();

    return () => {
      authListener.subscription.unsubscribe();
      supabase.removeChannel(channel);
      window.removeEventListener('yah_push_received', handlePushEvent);
    };
  }, []);

  const fetchNotifications = async () => {
    try {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false });
        
      if (data) {
        setNotifications(data.map(n => ({
          id: n.id,
          title: n.title,
          message: n.message,
          read: n.read,
          date: n.created_at,
          type: n.type as 'info' | 'success' | 'warning'
        })));
      }
    } catch (e) {
      console.error('Error fetching notifications', e);
    }
  };

  const requestPermission = async (userId?: string) => {
    if (isNative) {
      await pushNotificationService.init(userId);
      setPushToken(pushNotificationService.getToken());
      return;
    }

    setPushLoading(true);
    try {
      const result = await subscribeToWebPush(userId);
      setPermission(result.permission);
      setIsPushSubscribed(result.subscribed);

      if (result.reason === 'ios_install_required') {
        alert('No iPhone/iPad, adicione o site à Tela de Início primeiro ("Compartilhar → Adicionar à Tela de Início") e abra o app por lá para ativar notificações.');
      } else if (result.reason === 'unsupported') {
        alert('Seu navegador não suporta notificações push.');
      }
    } finally {
      setPushLoading(false);
    }
  };

  const disablePushNotifications = async () => {
    if (isNative) return;
    setPushLoading(true);
    try {
      const removed = await unsubscribeFromWebPush();
      if (removed) {
        setIsPushSubscribed(false);
      }
    } finally {
      setPushLoading(false);
    }
  };

  const sendNotification = async (title: string, message: string, type: Notification['type'] = 'info') => {
    const tempId = Math.random().toString();
    const newNotif: Notification = {
      id: tempId,
      title,
      message,
      read: false,
      date: new Date().toISOString(),
      type
    };

    setNotifications(prev => [newNotif, ...prev]);

    try {
      const { data } = await supabase.from('notifications').insert({
        title,
        message,
        type,
        read: false
      }).select().single();

      if (data) {
        setNotifications(prev => prev.map(n => n.id === tempId ? { ...n, id: data.id } : n));
      }
    } catch (e) {
      console.error('Error saving notification', e);
    }
  };

  const markAsRead = async (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    if (id.length > 10) {
      await supabase.from('notifications').update({ read: true }).eq('id', id);
    }
  };

  const markAllAsRead = async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    await supabase.from('notifications').update({ read: true }).eq('read', false);
  };

  return (
    <NotificationContext.Provider value={{ 
      notifications, 
      sendNotification, 
      markAsRead, 
      markAllAsRead, 
      requestPermission, 
      disablePushNotifications,
      permission,
      isNativePush: isNative,
      pushToken,
      pushSupported: webPushCaps.isSupported,
      isPushSubscribed,
      requiresIosHomeScreen: webPushCaps.requiresIosHomeScreen,
      pushLoading,
    }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
}
