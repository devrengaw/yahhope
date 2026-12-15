import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link, Outlet } from 'react-router-dom';
import { 
  Home, 
  Heart, 
  Briefcase, 
  Newspaper, 
  DollarSign, 
  Bell, 
  LogOut, 
  User, 
  Receipt,
  X,
  CheckCircle,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  GraduationCap,
  QrCode
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { isNative, initializeNativeApp } from '../../lib/capacitor';
import { DonationModal } from '../common/DonationModal';
import { useLanguage } from '../../contexts/LanguageContext';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { getDefaultAuthorizedRouteForUser } from '../../lib/universityPermissions';
import { KitDistribution, listMyKitDistributions } from '../../services/productKitsService';
import { supabase } from '../../lib/supabase';

export function MobileDonorLayout({ children }: { children?: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { tr, isEn } = useLanguage();
  const {
    notifications,
    markAsRead,
    markAllAsRead,
    requestPermission,
    disablePushNotifications,
    permission,
    isPushSubscribed,
    requiresIosHomeScreen,
    pushSupported,
    isNativePush,
    pushLoading,
  } = useNotification();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [myKits, setMyKits] = useState<KitDistribution[]>([]);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  useEffect(() => {
    // Setup native mobile hooks
    initializeNativeApp();
  }, []);

  useEffect(() => {
    if (!user?.id && !user?.email) return;
    let active = true;

    const loadMyKits = async () => {
      try {
        const data = await listMyKitDistributions(user?.id, user?.email);
        if (active) setMyKits(data);
      } catch {
        // Ignore if table not yet migrated
      }
    };

    loadMyKits();

    const channel = supabase
      .channel(`portal-profile-kits-${user?.id || 'guest'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kit_distributions' },
        () => {
          loadMyKits();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.email, isProfileOpen]);

  const unreadCount = notifications.filter(n => !n.read).length;
  const canAccessAdminArea = ['ADMIN', 'USER', 'STAFF', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR', 'OBSERVER'].includes(
    (user?.role || '').toUpperCase()
  );
  const adminAreaRoute = user ? getDefaultAuthorizedRouteForUser(user) : '/workspace';

  const navItems = [
    { key: 'dashboard', label: tr('Visão Geral', 'Overview'), path: '/portal/dashboard', icon: Home },
    { key: 'children', label: tr('Crianças', 'Children'), path: '/portal/sponsorship', icon: Heart },
    { key: 'university', label: tr('Futuro Univ.', 'Univ. Future'), path: '/portal/futuro-universitario', icon: GraduationCap },
    { key: 'projects', label: tr('Projetos', 'Projects'), path: '/portal/projects', icon: Briefcase },
    { key: 'donations', label: tr('Fazer Doação', 'Donate'), path: '/portal/donations', icon: DollarSign },
    { key: 'my-donations', label: tr('Minhas Doações', 'My Donations'), path: '/portal/my-donations', icon: Receipt },
    { key: 'blog', label: 'Blog', path: '/portal/blog', icon: Newspaper },
  ];

  const isActive = (path: string) => {
    if (path === '/portal/dashboard') {
      return location.pathname === '/portal' || location.pathname === '/portal/dashboard';
    }
    return location.pathname.startsWith(path);
  };

  const isPushEnabled = permission === 'granted' && isPushSubscribed;

  const handleTogglePush = async () => {
    if (pushLoading || isNativePush) return;
    setPushFeedback(null);

    if (isPushEnabled) {
      await disablePushNotifications();
      return;
    }

    if (requiresIosHomeScreen) {
      await requestPermission(user?.id);
      return;
    }

    if (!pushSupported) {
      setPushFeedback(
        tr(
          'Este navegador não suporta notificações push.',
          'This browser does not support push notifications.'
        )
      );
      return;
    }

    if (permission === 'denied') {
      setPushFeedback(
        tr(
          'As notificações estão bloqueadas. Libere a permissão nas configurações do navegador ou do aparelho.',
          'Notifications are blocked. Allow permission in your browser or device settings.'
        )
      );
      return;
    }

    await requestPermission(user?.id);
  };

  const handleLogout = async () => {
    setIsProfileOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans select-none">
      {/* Top Header Responsivo: Mobile & Desktop */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 pt-safe transition-all shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-18 lg:h-20 flex items-center justify-between gap-3 lg:gap-4">
          
          {/* Logo & Tag YAH Hope */}
          <div className="flex items-center gap-3 xl:gap-5 flex-1 min-w-0">
            <Link 
              to="/portal/dashboard" 
              className="flex items-center gap-3 shrink-0 group outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/50 rounded-2xl p-1 -m-1"
            >
              <img 
                src="/logo-black.png" 
                alt="YAH Hope" 
                className="h-9 lg:h-10 w-auto shrink-0 object-contain group-hover:opacity-90 transition-opacity"
              />
              <div className="hidden sm:block lg:hidden border-l border-slate-200/80 pl-3 shrink-0">
                <span className="text-[10px] font-gotham-bold text-[#F49853] uppercase tracking-widest leading-none flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F49853] animate-pulse shrink-0"></span>
                  {tr('Portal do Mantenedor', 'Supporter Portal')}
                </span>
              </div>
            </Link>

            {/* Menu de Navegação Superior (Desktop lg:flex) */}
            <nav className="hidden lg:flex items-center gap-1 flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1">
              {navItems.map((item) => {
                const active = isActive(item.path);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`px-2.5 py-2 rounded-xl text-xs font-gotham-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/50 ${
                      active
                        ? 'bg-orange-50/90 text-[#F49853] shadow-xs ring-1 ring-orange-200/60'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    <Icon size={15} strokeWidth={active ? 2.5 : 2} className={`shrink-0 ${active ? 'text-[#F49853]' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Ações da Direita: Visitar Site, Notificação e Perfil */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Atalho para Área Administrativa (se for admin, staff ou colaborador) */}
            {canAccessAdminArea && (
              <Link
                to={adminAreaRoute}
                title={tr('Área Administrativa', 'Admin Area')}
                className="hidden sm:flex items-center gap-1.5 text-xs font-gotham-bold text-slate-700 hover:text-white bg-slate-100 hover:bg-slate-900 px-2.5 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all shadow-xs"
              >
                <ShieldCheck size={14} className="text-[#F49853] shrink-0" />
                <span className="lg:hidden 2xl:inline">{tr('Área Administrativa', 'Admin Area')}</span>
                <span className="hidden lg:inline 2xl:hidden">Admin</span>
              </Link>
            )}

            {/* Link para o site principal (apenas desktop) */}
            <Link
              to="/"
              title={tr('Site Principal', 'Main Website')}
              className="hidden lg:flex items-center gap-1.5 text-xs font-gotham-bold text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all"
            >
              <span className="hidden 2xl:inline">{tr('Site Principal', 'Main Website')}</span>
              <ExternalLink size={14} className="shrink-0" />
            </Link>

            <LanguageSwitcher className="shrink-0" />

            {/* Sino de Notificações */}
            <button
              onClick={() => setIsNotifOpen(true)}
              className="relative p-2.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all cursor-pointer shrink-0"
              aria-label={tr('Notificações', 'Notifications')}
            >
              <Bell size={20} />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center ring-2 ring-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Avatar / Menu do Usuário */}
            <button
              onClick={() => setIsProfileOpen(true)}
              className="flex items-center gap-2 p-1 pl-1.5 pr-2.5 rounded-full hover:bg-slate-100 transition-all cursor-pointer border border-slate-200/80 shadow-xs hover:border-orange-200 shrink-0"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-orange-100 to-amber-100 border border-orange-200 text-[#F49853] font-black text-xs flex items-center justify-center shadow-xs shrink-0 overflow-hidden">
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name || 'Avatar'} className="w-full h-full object-cover" />
                ) : (
                  user?.name ? user.name[0].toUpperCase() : 'M'
                )}
              </div>
              <div className="hidden sm:flex lg:hidden xl:flex flex-col text-left">
                <span className="text-xs font-gotham-bold text-slate-800 max-w-[100px] truncate leading-tight">
                  {user?.name?.split(' ')[0] || tr('Mantenedor', 'Supporter')}
                </span>
                <span className="text-[9px] font-gotham-medium text-amber-600 uppercase tracking-tight leading-none">
                  {tr('Mantenedor', 'Supporter')}
                </span>
              </div>
            </button>
          </div>

        </div>
      </header>

      {/* Main Content View Amplo e Responsivo */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6 pb-24 lg:pb-16">
        {children || <Outlet />}
      </main>

      {/* Bottom Navigation Bar (Visível APENAS no Mobile/Tablet lg:hidden) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200/80 pb-safe shadow-lg shadow-slate-900/5">
        <div className="max-w-md mx-auto px-2 flex items-center justify-around h-16">
          {navItems.slice(0, 5).map((item) => {
            const active = isActive(item.path);
            const Icon = item.icon;

            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`relative flex flex-col items-center justify-center w-16 h-14 rounded-2xl transition-all ${
                  active ? 'text-[#F49853] font-bold' : 'text-slate-400 hover:text-slate-600 font-medium'
                }`}
              >
                <div
                  className={`relative p-1.5 rounded-xl transition-all ${
                    active ? 'bg-orange-50 scale-105' : ''
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                  {item.key === 'children' && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-rose-500 rounded-full"></span>
                  )}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight font-black truncate max-w-[58px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notification Drawer / Modal */}
      {isNotifOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col pt-safe pb-safe animate-slideLeft">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="text-amber-500" size={20} />
                <h3 className="font-black text-slate-900 text-lg">{tr('Notificações', 'Notifications')}</h3>
                {unreadCount > 0 && (
                  <span className="text-xs bg-amber-100 text-amber-800 font-black px-2 py-0.5 rounded-full">
                    {unreadCount} {tr('novas', 'new')}
                  </span>
                )}
              </div>
              <button
                onClick={() => setIsNotifOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
              >
                <X size={20} />
              </button>
            </div>

            {/* Notification Permission / Push Status Banner */}
            {requiresIosHomeScreen ? (
              <div className="m-4 p-4 rounded-2xl bg-sky-50 border border-sky-200">
                <p className="text-xs font-bold text-sky-900 mb-1">
                  {tr(
                    'Receba alertas no seu iPhone/iPad',
                    'Receive alerts on your iPhone/iPad'
                  )}
                </p>
                <p className="text-[11px] text-sky-800 leading-relaxed">
                  {tr(
                    'Toque em Compartilhar e depois em "Adicionar à Tela de Início". Ao abrir o app pelo ícone salvo, você poderá ativar as notificações.',
                    'Tap Share and then "Add to Home Screen". When you open the app from the saved icon, you can enable notifications.'
                  )}
                </p>
              </div>
            ) : (pushSupported || isNativePush) && (permission !== 'granted' || (!isNativePush && !isPushSubscribed)) ? (
              <div className="m-4 p-4 rounded-2xl bg-amber-50 border border-amber-200">
                <p className="text-xs font-bold text-amber-900 mb-2">
                  {permission === 'denied'
                    ? tr(
                        'As notificações estão bloqueadas nas configurações deste navegador/aparelho.',
                        'Notifications are blocked in this browser/device settings.'
                      )
                    : tr(
                        'Ative as notificações para receber novidades sobre suas crianças e a Casa Nutri!',
                        'Enable notifications to receive updates about your children and Casa Nutri!'
                      )}
                </p>
                {permission !== 'denied' && (
                  <button
                    onClick={() => requestPermission(user?.id)}
                    disabled={pushLoading}
                    className="w-full py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-black rounded-xl transition-all shadow-xs cursor-pointer"
                  >
                    {pushLoading
                      ? tr('Ativando...', 'Enabling...')
                      : tr('Permitir Notificações Push', 'Allow Push Notifications')}
                  </button>
                )}
              </div>
            ) : !isNativePush && isPushSubscribed ? (
              <div className="mx-4 mt-4 px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-bold">
                  <CheckCircle size={15} className="text-emerald-600 shrink-0" />
                  <span>{tr('Notificações push ativas neste aparelho', 'Push notifications active on this device')}</span>
                </div>
                <button
                  onClick={disablePushNotifications}
                  disabled={pushLoading}
                  className="text-[10px] font-bold text-emerald-700 hover:text-emerald-900 underline shrink-0 cursor-pointer"
                >
                  {tr('Desativar', 'Disable')}
                </button>
              </div>
            ) : null}

            {/* Notification Items List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="text-center py-16 text-slate-400 text-xs">
                  <Bell size={32} className="mx-auto mb-2 opacity-30" />
                  {tr('Nenhuma notificação no momento.', 'No notifications at the moment.')}
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => markAsRead(notif.id)}
                    className={`pt-3 first:pt-0 cursor-pointer transition-all ${
                      !notif.read ? 'bg-amber-50/50 p-3 rounded-2xl -mx-1' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-black text-slate-900">{notif.title}</h4>
                      {!notif.read && (
                        <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 mt-1"></span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{notif.message}</p>
                    <span className="text-[10px] text-slate-400 mt-2 block font-medium">
                      {new Date(notif.date).toLocaleDateString(isEn ? 'en-US' : 'pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>

            {notifications.length > 0 && (
              <div className="p-4 border-t border-slate-100">
                <button
                  onClick={markAllAsRead}
                  className="w-full py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all"
                >
                  {tr('Marcar todas como lidas', 'Mark all as read')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Profile / Menu Drawer */}
      {isProfileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col pt-safe pb-safe animate-slideLeft">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg">{tr('Meu Perfil', 'My Profile')}</h3>
              <button
                onClick={() => setIsProfileOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
              >
                <X size={20} />
              </button>
            </div>

            {/* Profile Info Header */}
            <div className="p-6 text-center border-b border-slate-100 bg-slate-50/50">
              <div className="w-16 h-16 rounded-full bg-amber-500 text-white font-black text-xl flex items-center justify-center mx-auto shadow-md shadow-amber-500/20 mb-3 overflow-hidden">
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name || 'Avatar'} className="w-full h-full object-cover" />
                ) : (
                  user?.name ? user.name[0].toUpperCase() : 'A'
                )}
              </div>
              <h4 className="font-black text-slate-900 text-base">{user?.name || tr('Apoiador YAH Hope', 'YAH Hope Supporter')}</h4>
              <p className="text-xs text-slate-500 mt-0.5">{user?.email}</p>
              <div className="inline-flex items-center gap-1.5 mt-2 bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full">
                <Heart size={12} fill="currentColor" /> {tr('Apoiador Ativo', 'Active Supporter')}
              </div>

              {myKits.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {myKits.map((k) => (
                    <Link
                      key={k.id}
                      to="/portal/kits"
                      onClick={() => setIsProfileOpen(false)}
                      className={`block p-2.5 rounded-2xl border text-left transition-all ${
                        k.status === 'delivered'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-teal-50 border-teal-200 text-teal-900 hover:bg-teal-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black truncate">
                          {k.kit?.name || tr('Kit YAH Hope', 'YAH Hope Kit')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                            k.status === 'delivered'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {k.status === 'delivered'
                            ? tr('Kit Retirado', 'Kit Picked Up')
                            : tr('Disponível', 'Available')}
                        </span>
                      </div>
                      {k.status === 'delivered' && k.delivered_at ? (
                        <p className="text-[10px] text-emerald-700 mt-0.5">
                          {tr('Retirado em', 'Picked up on')}{' '}
                          {new Date(k.delivered_at).toLocaleDateString(isEn ? 'en-US' : 'pt-BR')}
                        </p>
                      ) : (
                        <p className="text-[10px] text-teal-700 mt-0.5">
                          {tr('Toque para abrir seu QR Code de retirada', 'Tap to open your pickup QR Code')}
                        </p>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Profile Menu Links */}
            <div className="p-4 space-y-2 flex-1 overflow-y-auto">
              <Link
                to="/portal/profile"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 transition-all text-xs font-bold shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <User size={18} className="text-amber-400" />
                  <span>{tr('Editar Meu Perfil', 'Edit My Profile')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              {canAccessAdminArea && (
                <Link
                  to={adminAreaRoute}
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-orange-50/80 border border-orange-200/60 text-slate-800 hover:bg-orange-100/80 transition-all text-xs font-bold"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck size={18} className="text-[#F49853]" />
                    <span>{tr('Painel Administrativo', 'Admin Dashboard')}</span>
                  </div>
                  <ChevronRight size={16} className="text-orange-400" />
                </Link>
              )}

              {!isNativePush && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          isPushEnabled
                            ? 'bg-emerald-100 text-emerald-600'
                            : permission === 'denied'
                              ? 'bg-rose-100 text-rose-500'
                              : 'bg-amber-100 text-amber-600'
                        }`}
                      >
                        <Bell size={18} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">
                          {tr('Notificações do App', 'App Notifications')}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {pushLoading
                            ? tr('Atualizando...', 'Updating...')
                            : requiresIosHomeScreen
                              ? tr('Adicione à Tela de Início (iOS)', 'Add to Home Screen (iOS)')
                              : !pushSupported
                                ? tr('Indisponível neste navegador', 'Unavailable in this browser')
                                : permission === 'denied'
                                  ? tr('Bloqueadas no navegador', 'Blocked in browser')
                                  : isPushEnabled
                                    ? tr('Ativadas neste aparelho', 'Enabled on this device')
                                    : tr('Desativadas neste aparelho', 'Disabled on this device')}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPushEnabled}
                      aria-label={tr('Autorizar notificações do app', 'Allow app notifications')}
                      onClick={handleTogglePush}
                      disabled={pushLoading}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F49853] disabled:opacity-60 disabled:cursor-wait ${
                        isPushEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isPushEnabled ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {pushFeedback && (
                    <p className="mt-2.5 text-[11px] leading-relaxed text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-2.5 py-2">
                      {pushFeedback}
                    </p>
                  )}
                </div>
              )}

              <Link
                to="/portal/kits"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <QrCode size={18} className="text-teal-600" />
                  <span>{tr('Meus Kits & QR Code', 'My Kits & QR Code')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              <Link
                to="/portal/donations"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <Receipt size={18} className="text-amber-500" />
                  <span>{tr('Minhas Doações & Recibos', 'My Donations & Receipts')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              <Link
                to="/portal/sponsorship"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <Heart size={18} className="text-rose-500" />
                  <span>{tr('Minhas Crianças Apadrinhadas', 'My Sponsored Children')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              <Link
                to="/portal/futuro-universitario"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <GraduationCap size={18} className="text-indigo-600" />
                  <span>{tr('Programa Futuro Universitário', 'University Future Program')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              <Link
                to="/portal/apadrinhar"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <Heart size={18} className="text-[#F49853]" />
                  <span>{tr('Central de Apadrinhamento', 'Sponsorship Center')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>

              <Link
                to="/politica-de-privacidade"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center justify-between p-3.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition-all text-xs font-bold"
              >
                <div className="flex items-center gap-3">
                  <User size={18} className="text-slate-400" />
                  <span>{tr('Política de Privacidade', 'Privacy Policy')}</span>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </Link>
            </div>

            {/* Logout Button */}
            <div className="p-4 border-t border-slate-100 pb-safe">
              <button
                onClick={handleLogout}
                className="w-full py-3 px-4 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                <LogOut size={16} />
                <span>{tr('Sair da Conta', 'Sign Out')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Global de Doações para o Portal */}
      <DonationModal />
    </div>
  );
}
