/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PublicLayout } from './components/PublicLayout';
import { Home } from './pages/public/Home';
import { Login } from './pages/public/Login';
import { Campaign } from './pages/public/Campaign';
import { CampaignDisplay } from './pages/public/CampaignDisplay';
import { PrivacyPolicy } from './pages/public/PrivacyPolicy';
import { TermsOfService } from './pages/public/TermsOfService';
import { AboutUs } from './pages/public/AboutUs';
import { MissionVisionValues } from './pages/public/MissionVisionValues';
import { CampaignHotsite } from './pages/public/CampaignHotsite';
import { Accountability2026 } from './pages/public/Accountability2026';
import { CampaignHotsiteAdmin } from './pages/admin/CampaignHotsiteAdmin';

import { Settings } from './pages/admin/Settings';
import { Profile } from './pages/admin/Profile';
import { Finance as AdminFinance } from './pages/admin/Finance';
import { HomeVisits } from './pages/HomeVisits';
import { SponsorDashboard } from './pages/portal/SponsorDashboard';
import { SponsorshipGallery } from './pages/portal/SponsorshipGallery';
import { SupporterStore } from './pages/portal/SupporterStore';
import { PortalMessages } from './pages/portal/PortalMessages';
import { PortalGifts } from './pages/portal/PortalGifts';
import { SupporterLanding } from './pages/public/SupporterLanding';
import { MonthlyDonor } from './pages/public/MonthlyDonor';
import { VolunteerAndPartnerships } from './pages/public/VolunteerAndPartnerships';
import { LocalProjects } from './pages/public/LocalProjects';
import { Blog } from './pages/public/Blog';
import { Ecommerce } from './pages/public/Ecommerce';
import { Projects } from './pages/erp/Projects';
import { WorkspaceChat } from './pages/erp/WorkspaceChat';
import { Calendar } from './pages/erp/Calendar';
import { Dashboard } from './pages/Dashboard';
import { Patients } from './pages/Patients';
import { PatientDetails } from './pages/PatientDetails';
import { NewPatient } from './pages/NewPatient';
import { WaitingList } from './pages/WaitingList';
import { Management } from './pages/Management';
import { Inventory } from './pages/Inventory';
import { Atendimentos } from './pages/Atendimentos';
import { InventoryProvider } from './contexts/InventoryContext';
import { AtendimentoProvider } from './contexts/AtendimentoContext';
import { VisitProvider } from './contexts/VisitContext';
import { PatientProvider } from './contexts/PatientContext';
import { ProjectProvider } from './contexts/ProjectContext';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { AnnouncementProvider } from './contexts/AnnouncementContext';
import { ImpactProvider } from './contexts/ImpactContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { FundraisingProvider } from './contexts/FundraisingContext';
import { StoreProvider } from './contexts/StoreContext';
import { CommDashboard } from './pages/communication/CommDashboard';
import { CommProjects } from './pages/communication/CommProjects';

import { SetPassword } from './pages/public/SetPassword';
import { SponsorSetup } from './pages/public/SponsorSetup';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { CommChat } from './pages/communication/CommChat';
import { CommBlogAdmin } from './pages/communication/CommBlogAdmin';
import { CommEmailTemplates } from './pages/communication/CommEmailTemplates';
import { CommEmailCampaigns } from './pages/communication/CommEmailCampaigns';
import { CommCosts } from './pages/communication/CommCosts';
import { CommNewsletter } from './pages/communication/CommNewsletter';
import { CommPushNotifications } from './pages/communication/CommPushNotifications';
import { NutritionSupporterUpdates } from './pages/nutrition/SupporterUpdates';
import { ImpactFeedManager } from './pages/admin/ImpactFeedManager';
import { SupporterMessages } from './pages/admin/SupporterMessages';
import { NutritionMessages } from './pages/nutrition/NutritionMessages';
import { NutritionFinance } from './pages/nutrition/NutritionFinance';
import { GiftManager } from './pages/admin/GiftManager';
import { FundraisingManager } from './pages/admin/FundraisingManager';
import { AdminStoreManager } from './pages/admin/AdminStoreManager';
import { HomeHighlightsManager } from './pages/admin/HomeHighlightsManager';
import { ImpactMetricsManager } from './pages/admin/ImpactMetricsManager';
import { TopBannerManager } from './pages/admin/TopBannerManager';
import { AdminAnalyticsDashboard } from './pages/admin/AdminAnalyticsDashboard';
import { VolunteerPartnershipsAdmin } from './pages/admin/VolunteerPartnershipsAdmin';
import { AnalyticsTracker } from './components/analytics/AnalyticsTracker';
import { HomeHighlightsProvider } from './contexts/HomeHighlightsContext';
import { ImpactMetricsProvider } from './contexts/ImpactMetricsContext';
import { TopBannerProvider } from './contexts/TopBannerContext';
import { BlogProvider } from './contexts/BlogContext';
import { WebsiteProjectsProvider } from './contexts/WebsiteProjectsContext';
import { NewsletterProvider } from './contexts/NewsletterContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { WorkspaceLayout } from './components/workspace/WorkspaceLayout';
import { WorkspaceViewContainer } from './pages/erp/WorkspaceViewContainer';
import { TeamProvider } from './contexts/TeamContext';
import { TeamsContainer } from './pages/erp/teams/TeamsContainer';
import { MyTasksView } from './pages/erp/MyTasksView';
import { GlobalSearchView } from './pages/erp/GlobalSearchView';
import { WorkspaceHome } from './pages/erp/WorkspaceHome';
import { WorkspaceInbox } from './pages/erp/WorkspaceInbox';
import { WorkspaceProjects } from './pages/erp/WorkspaceProjects';
import { WorkspaceCalendarPage } from './pages/erp/WorkspaceCalendarPage';
import { CalendarProvider } from './contexts/CalendarContext';
import { DonationModalProvider } from './contexts/DonationModalContext';

import { isNative, initializeNativeApp } from './lib/capacitor';
import { PortalLogin } from './pages/portal/PortalLogin';
import { MobileDonorLayout } from './components/mobile/MobileDonorLayout';
import { MobileDonorHome } from './pages/portal/mobile/MobileDonorHome';
import { MobileDonorChildren } from './pages/portal/mobile/MobileDonorChildren';
import { MobileDonorProjects } from './pages/portal/mobile/MobileDonorProjects';
import { MobileDonorBlog } from './pages/portal/mobile/MobileDonorBlog';
import { MobileDonorDonate } from './pages/portal/mobile/MobileDonorDonate';
import { MobileDonorSponsor } from './pages/portal/mobile/MobileDonorSponsor';
import { PortalMyDonations } from './pages/portal/PortalMyDonations';
import { PortalUniversityProgram } from './pages/portal/PortalUniversityProgram';
import { PortalKits } from './pages/portal/PortalKits';
import { ProductKits } from './pages/products/ProductKits';
import { UniversityProvider } from './contexts/UniversityContext';
import { getUserAuthorizedModules, getDefaultAuthorizedRouteForUser, getFirstAuthorizedNutritionRoute, getFirstAuthorizedAdminRoute } from './lib/universityPermissions';
import { UniversityPermissionGuard } from './pages/university/UniversityPermissionGuard';
import { UniversityDashboard } from './pages/university/UniversityDashboard';
import { UniversityStudents } from './pages/university/UniversityStudents';
import { UniversityScholarships } from './pages/university/UniversityScholarships';
import { UniversityMentors } from './pages/university/UniversityMentors';
import { UniversityAcademic } from './pages/university/UniversityAcademic';
import { UniversitySupporters } from './pages/university/UniversitySupporters';
import { UniversityReports } from './pages/university/UniversityReports';
import { UniversitySettings } from './pages/university/UniversitySettings';

function ProtectedRoute({
  children,
  allowedRoles,
  requiredModule
}: {
  children: React.ReactNode;
  allowedRoles: string[];
  requiredModule?: 'admin' | 'workspace' | 'communication' | 'nutrition' | 'university' | 'products';
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#F49853]"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" />;
  }
  
  // Admin has access to everything
  if (user.role === 'ADMIN') return <>{children}</>;

  // Check if role is allowed
  if (!allowedRoles.includes(user.role)) {
    const fallback = getDefaultAuthorizedRouteForUser(user);
    
    // Prevent infinite loop if already at fallback
    if (location.pathname.startsWith(fallback)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="p-8 text-center bg-white rounded-2xl shadow-sm border border-slate-100 max-w-md">
            <h2 className="text-xl font-bold text-slate-800 mb-2">Acesso Restrito</h2>
            <p className="text-slate-500 mb-6">Seu perfil ({user.role}) não possui permissão para acessar esta área.</p>
            <button onClick={() => window.location.href = '/login'} className="text-blue-600 hover:underline">Voltar para o Login</button>
          </div>
        </div>
      );
    }
    
    return <Navigate to={fallback} />;
  }

  // Validação de permissão por módulo administrativo (sem alterar o modelo existente)
  if (requiredModule) {
    const modules = getUserAuthorizedModules(user);
    const isAuthorizedForModule =
      (requiredModule === 'admin' && modules.hasAdmin) ||
      (requiredModule === 'workspace' && modules.hasWorkspace) ||
      (requiredModule === 'communication' && modules.hasCommunication) ||
      (requiredModule === 'nutrition' && (modules.hasNutrition || user.role === 'OBSERVER')) ||
      (requiredModule === 'university' && modules.hasUniversity) ||
      (requiredModule === 'products' && modules.hasProducts);

    if (!isAuthorizedForModule) {
      const fallback = getDefaultAuthorizedRouteForUser(user);
      if (location.pathname.startsWith(fallback)) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-slate-50">
            <div className="p-8 text-center bg-white rounded-2xl shadow-sm border border-slate-100 max-w-md">
              <h2 className="text-xl font-bold text-slate-800 mb-2">Módulo Não Autorizado</h2>
              <p className="text-slate-500 mb-6">Você não possui permissão atribuída para acessar este módulo.</p>
              <button onClick={() => window.location.href = fallback} className="text-blue-600 hover:underline">Voltar</button>
            </div>
          </div>
        );
      }
      return <Navigate to={fallback} replace />;
    }
  }
  
  return <>{children}</>;
}

function ObserverRestricted({ children, requiredPermission }: { children: React.ReactNode; requiredPermission?: string }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <>{children}</>;

  const isAdmin = user.role === 'ADMIN' || user.email?.toLowerCase() === 'contato@yahhope.com';
  if (isAdmin) return <>{children}</>;

  // Para rotas exclusivas de escrita (ex: /patients/new) onde requiredPermission não é informado, bloqueia OBSERVER
  if (!requiredPermission) {
    if (user.role === 'OBSERVER') {
      return <Navigate to={getFirstAuthorizedNutritionRoute(user)} replace />;
    }
    return <>{children}</>;
  }

  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes('all')) return <>{children}</>;

  const hasPermission =
    perms.includes(requiredPermission) ||
    (requiredPermission === 'dashboard' && (perms.includes('nutrition-dashboard') || perms.includes('/nutrition'))) ||
    (requiredPermission === 'attendance' && (perms.includes('atendimento') || perms.includes('/nutrition/atendimento'))) ||
    (requiredPermission === 'inventory' && (perms.includes('estoque') || perms.includes('/nutrition/inventory')));

  if (!hasPermission) {
    const targetRoute = getFirstAuthorizedNutritionRoute(user);
    if (location.pathname !== targetRoute) {
      return <Navigate to={targetRoute} replace />;
    }
  }
  return <>{children}</>;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#F49853]"></div>
      </div>
    );
  }

  // Intercept password recovery flow to prevent auto-login redirect
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  if (hash.includes('type=recovery') || search.includes('type=recovery') || hash.includes('recovery') || search.includes('recovery')) {
    return <Navigate to="/set-password" />;
  }

  if (isNative) {
    if (!user) return <Navigate to="/login" />;
    return <Navigate to="/portal/dashboard" />;
  }

  if (!user) return <Navigate to="/login" />;
  if (user.role === 'SPONSOR') return <Navigate to="/portal/dashboard" />;
  if (user.role === 'ADMIN') return <Navigate to="/admin" />;
  if (user.role === 'OBSERVER') return <Navigate to={getDefaultAuthorizedRouteForUser(user)} />;
  return <Navigate to={getDefaultAuthorizedRouteForUser(user)} />;
}

export default function App() {
  React.useEffect(() => {
    initializeNativeApp();
  }, []);

  return (
    <LanguageProvider>
      <ConfirmProvider>
      <AuthProvider>
        <NotificationProvider>
          <FundraisingProvider>
            <AnnouncementProvider>
              <ImpactProvider>
                <PatientProvider>
                  <ProjectProvider>
                    <AtendimentoProvider>
                      <VisitProvider>
                        <InventoryProvider>
                          <StoreProvider>
                            <WorkspaceProvider>
                              <TeamProvider>
                                <CalendarProvider>
                                  <HomeHighlightsProvider>
                                    <ImpactMetricsProvider>
                                      <TopBannerProvider>
                                        <BlogProvider>
                                          <WebsiteProjectsProvider>
                                            <NewsletterProvider>
                                              <UniversityProvider>
                                          <Router>
                                            <AnalyticsTracker />
                                            <DonationModalProvider>
                                        <Routes>
                                          {/* Dedicated full-screen Display Route */}
                                          <Route path="/campanha-display" element={<CampaignDisplay />} />

                                          {/* Rotas Dedicadas do Hotsite da Campanha (Completamente isolado: Sem barra urgente, sem menus do site) */}
                                          <Route path="/campanha-yahhope" element={<CampaignHotsite />} />
                                          <Route path="/hotsite" element={<CampaignHotsite />} />
                                          <Route path="/participe" element={<CampaignHotsite />} />
                                          <Route path="/fazer-parte" element={<CampaignHotsite />} />

                                          {/* Se for o subdomínio campanha.yahhope.com, a rota raiz carrega o Hotsite isolado */}
                                          {typeof window !== 'undefined' && (window.location.hostname.startsWith('campanha.') || window.location.hostname === 'campanha.yahhope.com') && (
                                            <Route path="/" element={<CampaignHotsite />} />
                                          )}

                                          {/* Rotas Dedicadas da Prestação de Contas 2026 (prestacao2026.yahhope.com & QR Code do Cartão de Agradecimento) */}
                                          <Route path="/prestacao2026" element={<Accountability2026 />} />
                                          <Route path="/prestacao-de-contas" element={<Accountability2026 />} />
                                          <Route path="/prestacao-de-contas-2026" element={<Accountability2026 />} />

                                          {/* Se for o subdomínio prestacao2026.yahhope.com, a rota raiz carrega a Prestação de Contas 2026 */}
                                          {typeof window !== 'undefined' && (window.location.hostname.startsWith('prestacao2026.') || window.location.hostname === 'prestacao2026.yahhope.com') && (
                                            <Route path="/" element={<Accountability2026 />} />
                                          )}

                                          <Route element={<ErrorBoundary fallbackTitle="Falha ao carregar a página pública"><PublicLayout /></ErrorBoundary>}>
                                            <Route path="/portal/login" element={<Navigate to="/login" replace />} />
                                            <Route path="/app/login" element={<Navigate to="/login" replace />} />
                                            <Route path="/" element={isNative ? <Navigate to="/portal/dashboard" replace /> : <Home />} />
                                            <Route path="/sobre-nos" element={<AboutUs />} />
                                            <Route path="/sobre" element={<Navigate to="/sobre-nos" replace />} />
                                            <Route path="/missao-visao-valores" element={<MissionVisionValues />} />
                                            <Route path="/blog" element={<Blog />} />
                                            <Route path="/blog/:id" element={<Blog />} />
                                            <Route path="/loja" element={<Ecommerce />} />
                                            <Route path="/projetos" element={<LocalProjects />} />
                                            <Route path="/login" element={<Login />} />
                                            <Route path="/admin/login" element={<Navigate to="/login?mode=admin" replace />} />
                                            <Route path="/set-password" element={<SetPassword />} />
                                            <Route path="/finalizar-cadastro" element={<SponsorSetup />} />
                                            <Route path="/cadastro-apadrinhador" element={<SponsorSetup />} />
                                            <Route path="/apoiador" element={<SupporterLanding />} />
                                            <Route path="/mantenedor" element={<MonthlyDonor />} />
                                            <Route path="/seja-mantenedor" element={<Navigate to="/mantenedor" replace />} />
                                            <Route path="/como-ajudar/mantenedor" element={<Navigate to="/mantenedor" replace />} />
                                            <Route path="/voluntariado-e-parcerias" element={<VolunteerAndPartnerships />} />
                                            <Route path="/voluntariado" element={<Navigate to="/voluntariado-e-parcerias" replace />} />
                                            <Route path="/parcerias" element={<Navigate to="/voluntariado-e-parcerias" replace />} />
                                            <Route path="/como-ajudar/voluntariado" element={<Navigate to="/voluntariado-e-parcerias" replace />} />
                                            <Route path="/campanha" element={<Campaign />} />
                                            <Route path="/politica-de-privacidade" element={<PrivacyPolicy />} />
                                            <Route path="/termos-de-servico" element={<TermsOfService />} />
                                          </Route>

                                          <Route path="/admin/*" element={
                                            <ProtectedRoute allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR']} requiredModule="admin">
                                              <Layout module="admin">
                                                <Routes>
                                                  <Route path="/" element={<Navigate to="/admin/analytics" replace />} />
                                                  <Route path="/analytics" element={<AdminAnalyticsDashboard />} />
                                                  <Route path="/volunteers-partnerships" element={<VolunteerPartnershipsAdmin />} />
                                                  <Route path="/hotsite" element={<CampaignHotsiteAdmin />} />
                                                  <Route path="/home-highlights" element={<Navigate to="/communication/home-highlights" replace />} />
                                                  <Route path="/impact-metrics" element={<Navigate to="/communication/impact-metrics" replace />} />
                                                  <Route path="/top-banner" element={<Navigate to="/communication/top-banner" replace />} />
                                                  <Route path="/impact-feed" element={<ImpactFeedManager />} />
                                                  <Route path="/messages" element={<SupporterMessages />} />
                                                  <Route path="/gifts" element={<GiftManager />} />
                                                  <Route path="/fundraising" element={<FundraisingManager />} />
                                                  <Route path="/projects" element={<Projects />} />
                                                <Route path="/local-projects" element={<Settings />} />
                                                <Route path="/users" element={<Settings />} />
                                                <Route path="/finance" element={<AdminFinance />} />
                                                <Route path="/store" element={<AdminStoreManager />} />
                                                <Route path="/settings" element={<Settings />} />
                                                <Route path="/profile" element={<Profile />} />
                                                <Route path="*" element={<Navigate to="/admin/settings" replace />} />
                                              </Routes>
                                            </Layout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Workspace (Personal Workspace) - Novo ClickUp Style */}
                                        <Route path="/workspace" element={
                                          <ProtectedRoute allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR']} requiredModule="workspace">
                                            <Layout module="workspace">
                                              <WorkspaceLayout />
                                            </Layout>
                                          </ProtectedRoute>
                                        }>
                                          <Route index element={<WorkspaceViewContainer />} />
                                          <Route path="inicio" element={<WorkspaceHome />} />
                                          <Route path="inbox" element={<WorkspaceInbox />} />
                                          <Route path="projects" element={<WorkspaceProjects />} />
                                          <Route path="calendar" element={<WorkspaceCalendarPage />} />
                                          <Route path="equipes/*" element={<TeamsContainer />} />
                                          <Route path="my-tasks" element={<MyTasksView />} />
                                          <Route path="search" element={<GlobalSearchView />} />
                                          <Route path="chat/:id" element={<WorkspaceChat />} />
                                          <Route path="dm/:id" element={<WorkspaceChat />} />
                                          <Route path="*" element={<WorkspaceViewContainer />} />
                                        </Route>

                                        {/* Communication Module */}
                                        <Route path="/communication/*" element={
                                          <ProtectedRoute allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR']} requiredModule="communication">
                                            <Layout module="communication">
                                              <Routes>
                                                <Route path="/" element={<CommDashboard />} />
                                                <Route path="/top-banner" element={<TopBannerManager />} />
                                                <Route path="/home-highlights" element={<HomeHighlightsManager />} />
                                                <Route path="/impact-metrics" element={<ImpactMetricsManager />} />
                                                <Route path="/projects" element={<CommProjects />} />
                                                <Route path="/chat" element={<CommChat />} />
                                                <Route path="/blog" element={<CommBlogAdmin />} />
                                                <Route path="/campaigns" element={<CommEmailCampaigns />} />
                                                <Route path="/push-notifications" element={<CommPushNotifications />} />
                                                 <Route path="/email-templates" element={<CommEmailTemplates />} />
                                                 <Route path="/newsletter" element={<CommNewsletter />} />
                                                 <Route path="/costs" element={<CommCosts />} />
                                                <Route path="*" element={<div className="p-8 text-center text-slate-500">Módulo em desenvolvimento...</div>} />
                                              </Routes>
                                            </Layout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Nutrition Module */}
                                        <Route path="/nutrition/*" element={
                                          <ProtectedRoute allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR', 'OBSERVER']} requiredModule="nutrition">
                                            <Layout module="nutrition">
                                              <Routes>
                                                <Route path="/" element={<ObserverRestricted requiredPermission="dashboard"><Dashboard /></ObserverRestricted>} />
                                                <Route path="/patients" element={<ObserverRestricted requiredPermission="patients"><Patients /></ObserverRestricted>} />
                                                <Route path="/patients/new" element={<ObserverRestricted><NewPatient /></ObserverRestricted>} />
                                                <Route path="/patients/:id" element={<ObserverRestricted requiredPermission="patients"><PatientDetails /></ObserverRestricted>} />
                                                <Route path="/waiting-list" element={<ObserverRestricted requiredPermission="waiting-list"><WaitingList /></ObserverRestricted>} />
                                                <Route path="/updates" element={<ObserverRestricted requiredPermission="updates"><NutritionSupporterUpdates /></ObserverRestricted>} />
                                                <Route path="/inventory" element={<ObserverRestricted requiredPermission="inventory"><Inventory /></ObserverRestricted>} />
                                                <Route path="/management" element={<ObserverRestricted requiredPermission="management"><Management /></ObserverRestricted>} />
                                                <Route path="/finance" element={<ObserverRestricted requiredPermission="nutrition-finance"><ErrorBoundary fallbackTitle="Falha ao carregar Finanças da Nutrição"><NutritionFinance /></ErrorBoundary></ObserverRestricted>} />
                                                <Route path="/atendimento" element={<ObserverRestricted requiredPermission="attendance"><Atendimentos /></ObserverRestricted>} />
                                                <Route path="/visits" element={<ObserverRestricted requiredPermission="visits"><HomeVisits /></ObserverRestricted>} />
                                                <Route path="*" element={<div className="p-8 text-center text-slate-500">Módulo em desenvolvimento...</div>} />
                                              </Routes>
                                            </Layout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Produtos Module */}
                                        <Route path="/produtos/*" element={
                                          <ProtectedRoute
                                            allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR']}
                                            requiredModule="products"
                                          >
                                            <Layout module="products">
                                              <Routes>
                                                <Route path="/" element={<Navigate to="/produtos/kits" replace />} />
                                                <Route path="/kits" element={<ProductKits />} />
                                                <Route path="*" element={<Navigate to="/produtos/kits" replace />} />
                                              </Routes>
                                            </Layout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Futuro Universitário Module */}
                                        <Route path="/futuro-universitario/*" element={
                                          <ProtectedRoute
                                            allowedRoles={['ADMIN', 'USER', 'VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR']}
                                            requiredModule="university"
                                          >
                                            <Layout module="university">
                                              <Routes>
                                                <Route path="/" element={<UniversityDashboard />} />
                                                <Route path="/students" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:students:view', 'fu:students:create', 'fu:students:edit', 'fu:applications:approve']}>
                                                    <UniversityStudents />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/scholarships" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:scholarships:view', 'fu:scholarships:manage', 'fu:payments:approve', 'fu:payments:register']}>
                                                    <UniversityScholarships />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/mentors" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:mentors:view', 'fu:mentors:manage', 'fu:mentorships:manage']}>
                                                    <UniversityMentors />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/academic" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:academic:view', 'fu:academic:edit']}>
                                                    <UniversityAcademic />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/supporters" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:supporters:view', 'fu:supporters:manage']}>
                                                    <UniversitySupporters />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/reports" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:reports:view', 'fu:reports:export']}>
                                                    <UniversityReports />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="/settings" element={
                                                  <UniversityPermissionGuard requiredPermissions={['fu:settings:manage']}>
                                                    <UniversitySettings />
                                                  </UniversityPermissionGuard>
                                                } />
                                                <Route path="*" element={<Navigate to="/futuro-universitario" replace />} />
                                              </Routes>
                                            </Layout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Supporter Module / Portal (Mobile Donor Experience) */}
                                        <Route path="/portal/*" element={
                                          <ProtectedRoute allowedRoles={['ADMIN', 'USER', 'SPONSOR', 'PADRINHO', 'MANTENEDOR', 'STAFF', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS', 'COORDINATOR', 'OBSERVER']}>
                                            <MobileDonorLayout>
                                              <Routes>
                                                <Route path="/" element={<Navigate to="/portal/dashboard" replace />} />
                                                <Route path="/dashboard" element={<MobileDonorHome />} />
                                                <Route path="/sponsorship" element={<MobileDonorChildren />} />
                                                <Route path="/sponsorship/novo" element={<MobileDonorSponsor />} />
                                                <Route path="/apadrinhar" element={<MobileDonorSponsor />} />
                                                <Route path="/sponsor" element={<MobileDonorSponsor />} />
                                                <Route path="/projects" element={<MobileDonorProjects />} />
                                                <Route path="/futuro-universitario" element={<PortalUniversityProgram />} />
                                                <Route path="/blog" element={<MobileDonorBlog />} />
                                                <Route path="/blog/:id" element={<MobileDonorBlog />} />
                                                <Route path="/donations" element={<MobileDonorDonate />} />
                                                <Route path="/my-donations" element={<PortalMyDonations />} />
                                                <Route path="/shop" element={<SupporterStore />} />
                                                <Route path="/messages" element={<PortalMessages />} />
                                                <Route path="/gifts" element={<PortalGifts />} />
                                                <Route path="/kits" element={<PortalKits />} />
                                                <Route path="/profile" element={<Profile />} />
                                                <Route path="/impact" element={<MobileDonorHome />} />
                                                <Route path="*" element={<Navigate to="/portal/dashboard" replace />} />
                                              </Routes>
                                            </MobileDonorLayout>
                                          </ProtectedRoute>
                                        } />

                                        {/* Alias /profile and /app routes */}
                                        <Route path="/profile" element={<Navigate to="/portal/profile" replace />} />
                                        <Route path="/app/*" element={<Navigate to="/portal/dashboard" replace />} />
                                        
                                        <Route path="*" element={<Navigate to="/" replace />} />
                                      </Routes>
                                            </DonationModalProvider>
                                    </Router>
                                    </UniversityProvider>
                                    </NewsletterProvider>
                                  </WebsiteProjectsProvider>
                                </BlogProvider>
                                </TopBannerProvider>
                                </ImpactMetricsProvider>
                                </HomeHighlightsProvider>
                                </CalendarProvider>
                              </TeamProvider>
                            </WorkspaceProvider>
                          </StoreProvider>
                        </InventoryProvider>
                      </VisitProvider>
                    </AtendimentoProvider>
                  </ProjectProvider>
                </PatientProvider>
              </ImpactProvider>
            </AnnouncementProvider>
          </FundraisingProvider>
        </NotificationProvider>
      </AuthProvider>
    </ConfirmProvider>
    </LanguageProvider>
  );
}
