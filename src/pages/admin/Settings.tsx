import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  Settings as SettingsIcon, 
  Save, 
  Shield, 
  Globe, 
  Briefcase, 
  Plus, 
  LayoutGrid, 
  Kanban, 
  List,
  Mail,
  Camera,
  Link as LinkIcon,
  ExternalLink,
  MapPin,
  Search,
  Instagram,
  Youtube,
  Facebook,
  Linkedin
} from 'lucide-react';
import { UserCategorySettings } from '../../components/admin/UserCategorySettings';
import { LocalProjectsSettings } from '../../components/admin/LocalProjectsSettings';
import { ProjectSummary } from '../../components/erp/projects/ProjectSummary';
import { ProjectList } from '../../components/erp/projects/ProjectList';
import { ProjectKanban } from '../../components/erp/projects/ProjectKanban';
import { ProjectTableView } from '../../components/erp/projects/ProjectTableView';
import { ProjectModal } from '../../components/erp/projects/ProjectModal';
import { ProjectDetails } from '../../components/erp/projects/ProjectDetails';
import { TeamSummary } from '../../components/erp/team/TeamSummary';
import { TeamList } from '../../components/erp/team/TeamList';
import { TeamMemberModal } from '../../components/erp/team/TeamMemberModal';
import { Project, TeamMember } from '../../lib/mockData';
import { useProject } from '../../contexts/ProjectContext';
import { useLocation } from 'react-router-dom';
import { useNotification } from '../../contexts/NotificationContext';
import { useConfirm } from '../../contexts/ConfirmContext';

import { 
  getLocalOrgSettings, 
  fetchAndSyncOrgSettings, 
  saveOrgSettings, 
  OrganizationSettings 
} from '../../services/organizationSettingsService';
import { isInternalTeamUser, isSpamOrMockUser, purgeSpamUsersFromDatabase } from '../../utils/userCleanup';
import { fetchUserAccessOverrides, findUserAccessOverride, saveUserAccessOverride } from '../../lib/universityPermissions';
import { Loader2, Check } from 'lucide-react';

type SettingsTab = 'general' | 'projects' | 'local-projects' | 'users' | 'user-categories';

const CURRENT_USER_ID = '1';

export function Settings() {
  const { sendNotification } = useNotification();
  const { confirm, alert: showAlert } = useConfirm();
  const location = useLocation();
  
  // Determine active tab based on URL path
  const getActiveTab = (): SettingsTab => {
    const path = location.pathname;
    if (path.includes('/local-projects')) return 'local-projects';
    if (path.includes('/projects')) return 'projects';
    if (path.includes('/users')) return 'users';
    if (path.includes('/categories')) return 'user-categories';
    if (path.includes('/settings')) return 'general';
    return 'projects'; // Default
  };

  const activeTab = getActiveTab();
  
  // Organization State (Persistência Local + Supabase)
  const [orgInfo, setOrgInfo] = useState<OrganizationSettings>(getLocalOrgSettings());
  const [isSavingOrg, setIsSavingOrg] = useState(false);
  const [orgSaveSuccess, setOrgSaveSuccess] = useState(false);

  // Project State - Carregado diretamente do Supabase via ProjectContext
  const { projects, addProject, updateProject } = useProject();
  
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'kanban'>('grid');
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  // User/Team State
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userFilter, setUserFilter] = useState<'all' | 'supporters' | 'team'>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'site_accessed' | 'registered_only' | 'not_registered' | 'active' | 'inactive'>('all');
  const [userSearch, setUserSearch] = useState('');

  useEffect(() => {
    fetchUsers();
    fetchAndSyncOrgSettings().then(settings => {
      setOrgInfo(settings);
    });
  }, []);

  const fetchUsers = async () => {
    try {
      // Remove silenciosamente do banco eventuais registros falsos/bots
      purgeSpamUsersFromDatabase();

      const [
        usersRes,
        overridesMap,
        siteAccessRes,
        sponsorshipsRes,
        authStatusRes
      ] = await Promise.all([
        supabase.from('users').select('*'),
        fetchUserAccessOverrides(),
        supabase.from('site_settings').select('value').eq('key', 'user_site_access_v1').maybeSingle(),
        supabase.from('sponsorships').select('donor_email, donor_name, child_id, monthly_amount, status, sponsor_id'),
        supabase.functions.invoke('invite-user', { body: { action: 'list_auth_status' } }).catch(() => ({ data: null, error: true }))
      ]);

      if (usersRes.error) throw usersRes.error;
      const data = usersRes.data || [];

      const siteAccessMap: Record<string, any> =
        siteAccessRes?.data?.value && typeof siteAccessRes.data.value === 'object'
          ? (siteAccessRes.data.value as Record<string, any>)
          : {};

      const authByEmail = new Map<string, any>();
      const authList = Array.isArray((authStatusRes as any)?.data?.users) ? (authStatusRes as any).data.users : [];
      for (const au of authList) {
        const em = String(au?.email || '').trim().toLowerCase();
        if (em) authByEmail.set(em, au);
      }

      const spRoleByEmail = new Map<string, { role: 'SPONSOR' | 'MANTENEDOR'; name?: string }>();
      for (const sp of (sponsorshipsRes?.data || [])) {
        const em = String(sp?.donor_email || '').trim().toLowerCase();
        if (!em) continue;
        const isSponsor = sp.child_id !== null || Number(sp.monthly_amount || 0) >= 90;
        const existing = spRoleByEmail.get(em);
        if (!existing || (isSponsor && existing.role !== 'SPONSOR')) {
          spRoleByEmail.set(em, {
            role: isSponsor ? 'SPONSOR' : 'MANTENEDOR',
            name: sp.donor_name || existing?.name
          });
        }
      }

      const normalizeRoleValue = (raw: any, emailLower: string): TeamMember['role'] => {
        const upperRole = String(raw || 'USER').trim().toUpperCase();
        if (upperRole === 'SPONSOR' || upperRole === 'PADRINHO') return 'SPONSOR';
        if (upperRole === 'MANTENEDOR') return 'MANTENEDOR';
        if (upperRole === 'USER') {
          const spInfo = spRoleByEmail.get(emailLower);
          return spInfo ? spInfo.role : 'USER';
        }
        if (upperRole === 'MASTER') return 'admin';
        if (upperRole === 'COORDENADOR') return 'coordinator';
        if (upperRole === 'VOLUNTARIO') return 'volunteer';
        return String(raw || 'USER').toLowerCase() as TeamMember['role'];
      };

      const computeSiteAccess = (emailLower: string, dbUser?: any): {
        siteAccessStatus: 'accessed' | 'registered_only' | 'not_registered';
        lastAccessAt: string | null;
        isRegisteredInAuth: boolean;
      } => {
        const authInfo = authByEmail.get(emailLower);
        const accessLog = siteAccessMap[emailLower];
        const authLastSignIn = authInfo?.last_sign_in_at || null;
        const logLastAccess = accessLog?.last_access_at || null;

        let lastAccessAt: string | null = null;
        if (authLastSignIn && logLastAccess) {
          lastAccessAt = new Date(authLastSignIn).getTime() >= new Date(logLastAccess).getTime()
            ? authLastSignIn
            : logLastAccess;
        } else {
          lastAccessAt = authLastSignIn || logLastAccess || null;
        }

        const isRegisteredInAuth = Boolean(authInfo || accessLog || dbUser?.consent_date);

        if (lastAccessAt) {
          return { siteAccessStatus: 'accessed', lastAccessAt, isRegisteredInAuth: true };
        }
        if (isRegisteredInAuth) {
          return { siteAccessStatus: 'registered_only', lastAccessAt: null, isRegisteredInAuth: true };
        }
        return { siteAccessStatus: 'not_registered', lastAccessAt: null, isRegisteredInAuth: false };
      };

      const seenEmails = new Set<string>();
      const validUsers = data.filter(u => !isSpamOrMockUser(u));
      const mappedMembers: TeamMember[] = validUsers.map(u => {
        const cleanEmail = String(u.email || '').trim().toLowerCase();
        if (cleanEmail) seenEmails.add(cleanEmail);

        const savedOverride = findUserAccessOverride(overridesMap, { id: u.id, email: u.email });
        const rawRole = savedOverride?.role || u.role || 'USER';
        const normalizedRole = normalizeRoleValue(rawRole, cleanEmail);

        const isSiteAccount = ['SPONSOR', 'MANTENEDOR', 'USER'].includes(String(normalizedRole).toUpperCase());

        const resolvedPerms = Array.isArray(savedOverride?.permissions) && savedOverride!.permissions!.length > 0
          ? savedOverride!.permissions!
          : (Array.isArray(u.permissions) ? u.permissions : []);

        const accessState = computeSiteAccess(cleanEmail, u);

        return {
          id: u.id,
          name: savedOverride?.name || u.name || spRoleByEmail.get(cleanEmail)?.name || 'Sem Nome',
          email: u.email || '',
          role: normalizedRole,
          phone: savedOverride?.phone || u.phone || siteAccessMap[cleanEmail]?.phone || '-',
          department: savedOverride?.department || u.department || (isSiteAccount ? 'Cadastro pelo Site' : '-'),
          join_date: u.created_at ? u.created_at.split('T')[0] : new Date().toISOString().split('T')[0],
          status: (savedOverride?.status as TeamMember['status']) || u.status || 'active',
          category_id: savedOverride?.category_id || u.category_id || undefined,
          permissions: resolvedPerms,
          siteAccessStatus: accessState.siteAccessStatus,
          lastAccessAt: accessState.lastAccessAt,
          isRegisteredInAuth: accessState.isRegisteredInAuth
        } as TeamMember;
      });

      // Garante que Padrinhos e Mantenedores que já se cadastraram e acessaram o site
      // (via Supabase Auth ou log de acesso do site) também apareçam na Área de Usuários
      const extraEmails = new Set<string>([
        ...Array.from(authByEmail.keys()),
        ...Object.keys(siteAccessMap).map(k => k.trim().toLowerCase())
      ]);

      for (const em of extraEmails) {
        if (!em || seenEmails.has(em)) continue;
        const authInfo = authByEmail.get(em);
        const accessLog = siteAccessMap[em];
        const spInfo = spRoleByEmail.get(em);
        const candidateName = authInfo?.name || accessLog?.name || spInfo?.name || em.split('@')[0];
        const rawRole = spInfo?.role || authInfo?.role || accessLog?.role || 'SPONSOR';
        if (isSpamOrMockUser({ name: candidateName, email: em, role: rawRole })) continue;

        const normalizedRole = normalizeRoleValue(rawRole, em);
        const accessState = computeSiteAccess(em);
        const createdIso = authInfo?.created_at || accessLog?.registered_at || accessLog?.last_access_at || new Date().toISOString();

        seenEmails.add(em);
        mappedMembers.push({
          id: authInfo?.id || accessLog?.id || `site_${em}`,
          name: candidateName,
          email: em,
          role: normalizedRole,
          phone: accessLog?.phone || '-',
          department: 'Cadastro pelo Site',
          join_date: String(createdIso).split('T')[0],
          status: 'active',
          permissions: ['portal'],
          siteAccessStatus: accessState.siteAccessStatus,
          lastAccessAt: accessState.lastAccessAt,
          isRegisteredInAuth: accessState.isRegisteredInAuth
        });
      }

      setMembers(mappedMembers.sort((a, b) => {
        const aTime = a.lastAccessAt ? new Date(a.lastAccessAt).getTime() : new Date(a.join_date).getTime();
        const bTime = b.lastAccessAt ? new Date(b.lastAccessAt).getTime() : new Date(b.join_date).getTime();
        return bTime - aTime;
      }));
    } catch (e) {
      console.error('Error fetching users:', e);
    }
  };

  // Handlers
  const handleOrgChange = (field: keyof OrganizationSettings, value: string) => {
    setOrgInfo(prev => ({ ...prev, [field]: value }));
  };

  const handleSaveOrganization = async () => {
    setIsSavingOrg(true);
    setOrgSaveSuccess(false);
    try {
      const res = await saveOrgSettings(orgInfo);
      setIsSavingOrg(false);
      if (res.error) {
        showAlert(
          'Erro ao salvar no banco de dados',
          `As alterações foram mantidas localmente, mas falharam ao sincronizar com o Supabase: ${res.error}`
        );
        return;
      }
      if (res.warning) {
        showAlert('Atenção: Migração SQL Pendente', res.warning);
        return;
      }
      if (res.success) {
        setOrgSaveSuccess(true);
        sendNotification(
          'Configurações Salvas',
          'As configurações da organização foram salvas e sincronizadas com sucesso!',
          'success'
        );
        setTimeout(() => setOrgSaveSuccess(false), 3000);
      }
    } catch (err: any) {
      setIsSavingOrg(false);
      showAlert('Erro', 'Ocorreu um erro ao salvar as configurações: ' + (err?.message || 'Erro desconhecido'));
    }
  };
  
  // Project Handlers
  const handleSaveProject = (newProject: Project) => {
    addProject(newProject);
  };

  const handleUpdateProject = (updatedProject: Project) => {
    updateProject(updatedProject.id, updatedProject);
    if (selectedProject?.id === updatedProject.id) {
      setSelectedProject(updatedProject);
    }
  };

  const visibleProjects = projects;

  // User Handlers
  const handleSaveMember = async (newMember: Omit<TeamMember, 'id'>) => {
    if (selectedMember) {
      // Update existing
      try {
        const targetId = selectedMember.id;
        await saveUserAccessOverride({
          id: targetId,
          email: newMember.email,
          name: newMember.name,
          role: newMember.role,
          permissions: newMember.permissions || [],
          phone: newMember.phone,
          department: newMember.department,
          status: newMember.status,
          category_id: newMember.category_id,
        });
        
        const updated = members.map(m => m.id === targetId ? { ...newMember, id: targetId } : m);
        setMembers(updated);
        setSelectedMember(null);
        setIsUserModalOpen(false);
        sendNotification(
          'Acessos Salvos',
          `As permissões e informações de ${newMember.name} foram gravadas com sucesso.`,
          'success'
        );
      } catch (err: any) {
        console.error('Error updating user:', err);
        alert('Erro ao atualizar usuário: ' + err.message);
      }
    } else {
      // Create new - Save access override immediately and let Edge Function handle creation in Auth & public.users
      const member: TeamMember = {
        ...newMember,
        id: Math.random().toString(36).substring(2, 9),
      };
      await saveUserAccessOverride({
        email: member.email,
        name: member.name,
        role: member.role,
        permissions: member.permissions || [],
        phone: member.phone,
        department: member.department,
        status: member.status,
        category_id: member.category_id,
      });

      const updated = [member, ...members].sort((a, b) => 
        new Date(b.join_date).getTime() - new Date(a.join_date).getTime()
      );
      setMembers(updated);
      setIsUserModalOpen(false);
      
      // Asynchronously refetch to get the true ID from the DB eventually
      setTimeout(() => fetchUsers(), 3000);
      
      try {
        const { error } = await supabase.functions.invoke('invite-user', {
          body: {
            email: member.email,
            name: member.name,
            role: member.role,
            permissions: member.permissions || [],
            phone: member.phone,
            department: member.department,
            status: member.status,
            category_id: member.category_id
          }
        });
        
        if (error) throw error;
        showAlert('Convite Enviado', `Um e-mail de convite foi enviado para ${member.email} com as instruções para o primeiro acesso e definição de senha.`);
      } catch (err: any) {
        console.error('Error sending invite:', err);
        showAlert('Erro de Envio', `O usuário foi salvo localmente, mas houve um erro ao enviar o e-mail: ${err.message}`);
      }
    }
  };

  const handleDeleteMember = async (id: string) => {
    if (await confirm({ title: 'Excluir Usuário', message: 'Tem certeza que deseja excluir este usuário? Esta ação não pode ser desfeita.', type: 'danger' })) {
      try {
        // Garante exclusão na tabela public.users e tenta remover do Supabase Auth via Edge Function
        await supabase.from('users').delete().eq('id', id);
        await supabase.functions.invoke('delete-user', {
          body: { id }
        }).catch(() => {});
        
        setMembers(members.filter(m => m.id !== id));
      } catch (err: any) {
        console.error('Error deleting user:', err);
        showAlert('Erro', 'Erro ao excluir usuário: ' + err.message);
      }
    }
  };

  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);

  const handleEditMember = (member: TeamMember) => {
    setSelectedMember(member);
    setIsUserModalOpen(true);
  };

  const handleQuickRoleChange = async (member: TeamMember, newRole: TeamMember['role']) => {
    try {
      await saveUserAccessOverride({
        id: member.id,
        email: member.email,
        name: member.name,
        role: newRole,
        permissions: member.permissions,
        phone: member.phone,
        department: member.department,
        status: member.status,
        category_id: member.category_id,
      });

      setMembers(prev => prev.map(m => (m.id === member.id ? { ...m, role: newRole } : m)));
      const upperNew = String(newRole).toUpperCase();
      const label =
        upperNew === 'SPONSOR' ? 'Padrinho' :
        upperNew === 'MANTENEDOR' ? 'Mantenedor' :
        upperNew === 'ADMIN' ? 'Administrador(a)' :
        upperNew === 'STAFF' ? 'Equipe Administrativa' :
        upperNew === 'COORDINATOR' ? 'Coordenador(a)' :
        upperNew === 'VOLUNTEER' ? 'Voluntário(a)' :
        'Conta do Site';
      sendNotification(
        'Classificação Atualizada',
        `${member.name} agora está classificado(a) como ${label}.`,
        'success'
      );
    } catch (err: any) {
      console.error('Error updating role:', err);
      showAlert('Erro', 'Não foi possível alterar o tipo de apoiador: ' + (err?.message || 'Erro desconhecido'));
    }
  };

  const handleResendInvite = async (member: TeamMember) => {
    if (await confirm({ title: 'Reenviar Convite', message: `Deseja reenviar o e-mail de convite para ${member.name} (${member.email})?`, type: 'info' })) {
      try {
        const { error } = await supabase.functions.invoke('invite-user', {
          body: {
            email: member.email,
            name: member.name,
            role: member.role,
            permissions: member.permissions || [],
            phone: member.phone,
            department: member.department,
            status: member.status,
            category_id: member.category_id
          }
        });
        
        if (error) throw error;
        showAlert('Sucesso', `Um e-mail de convite foi reenviado com sucesso para ${member.email}!`);
      } catch (err: any) {
        console.error('Error resending invite:', err);
        showAlert('Erro', `Erro ao reenviar o e-mail: ${err.message}`);
      }
    }
  };

  return (
    <div className="animate-in fade-in duration-700">
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tighter flex items-center gap-3">
              <div className="p-2 bg-slate-900 rounded-xl">
                <Shield className="text-white" size={24} />
              </div>
              YAH Hope Central
            </h1>
            <p className="text-slate-500 mt-2 font-medium">Gestão administrativa e configurações globais.</p>
          </div>
          
          <div className="flex items-center gap-3 w-full sm:w-auto">
            {activeTab === 'projects' && (
              <>
                <div className="bg-slate-100 p-1 rounded-2xl flex items-center shrink-0">
                  <button onClick={() => setViewMode('grid')} className={`p-2.5 rounded-xl transition-all ${viewMode === 'grid' ? 'bg-white shadow-sm text-slate-900 font-bold' : 'text-slate-400 hover:text-slate-600'}`}><LayoutGrid size={20} /></button>
                  <button onClick={() => setViewMode('list')} className={`p-2.5 rounded-xl transition-all ${viewMode === 'list' ? 'bg-white shadow-sm text-slate-900 font-bold' : 'text-slate-400 hover:text-slate-600'}`}><List size={20} /></button>
                  <button onClick={() => setViewMode('kanban')} className={`p-2.5 rounded-xl transition-all ${viewMode === 'kanban' ? 'bg-white shadow-sm text-slate-900 font-bold' : 'text-slate-400 hover:text-slate-600'}`}><Kanban size={20} /></button>
                </div>
                <button onClick={() => setIsProjectModalOpen(true)} className="flex-grow sm:flex-grow-0 bg-slate-900 hover:bg-slate-800 text-white px-6 py-3.5 rounded-[1.25rem] font-bold flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xl shadow-slate-200">
                  <Plus size={20} /> Novo Projeto
                </button>
              </>
            )}
            {activeTab === 'users' && (
              <button onClick={() => setIsUserModalOpen(true)} className="bg-slate-900 hover:bg-slate-800 text-white px-6 py-3.5 rounded-[1.25rem] font-bold flex items-center gap-2 transition-all active:scale-95 shadow-xl shadow-slate-200 w-full sm:w-auto justify-center">
                <Plus size={20} /> Novo Usuário
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-[600px]">
          {activeTab === 'projects' && (
            <div className="space-y-8">
              <ProjectSummary projects={visibleProjects} />
              <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
                <div className="flex items-center justify-between mb-8 text-left">
                  <h2 className="text-xl font-black text-slate-900 uppercase tracking-tighter">Projetos Ativos</h2>
                  <span className="text-[10px] font-black text-slate-400 bg-slate-50 px-3 py-1.5 rounded-xl uppercase tracking-[0.2em] border border-slate-100">Visualização em {viewMode}</span>
                </div>
                {viewMode === 'grid' && <ProjectList projects={visibleProjects} onProjectClick={setSelectedProject} />}
                {viewMode === 'list' && <ProjectTableView projects={visibleProjects} onProjectClick={setSelectedProject} />}
                {viewMode === 'kanban' && <ProjectKanban projects={visibleProjects} onProjectClick={setSelectedProject} />}
              </div>
            </div>
          )}

          {activeTab === 'users' && (() => {
            const supporterMembers = members.filter(m => ['SPONSOR', 'MANTENEDOR', 'USER'].includes(String(m.role).toUpperCase()));
            const internalMembers = members.filter(m => isInternalTeamUser({ role: m.role }));
            const accessedSupportersCount = supporterMembers.filter(m => m.siteAccessStatus === 'accessed').length;
            const accessedAllCount = members.filter(m => m.siteAccessStatus === 'accessed').length;
            const registeredOnlyCount = members.filter(m => m.siteAccessStatus === 'registered_only').length;
            const notRegisteredCount = members.filter(m => m.siteAccessStatus === 'not_registered').length;

            const filteredMembers = members.filter(m => {
              const matchesSearch = !userSearch.trim() ||
                m.name.toLowerCase().includes(userSearch.toLowerCase()) ||
                m.email.toLowerCase().includes(userSearch.toLowerCase());
              if (!matchesSearch) return false;
              if (userFilter === 'supporters' && !['SPONSOR', 'MANTENEDOR', 'USER'].includes(String(m.role).toUpperCase())) return false;
              if (userFilter === 'team' && !isInternalTeamUser({ role: m.role })) return false;

              if (userStatusFilter === 'site_accessed') return m.siteAccessStatus === 'accessed';
              if (userStatusFilter === 'registered_only') return m.siteAccessStatus === 'registered_only';
              if (userStatusFilter === 'not_registered') return m.siteAccessStatus === 'not_registered';
              if (userStatusFilter === 'active') return m.status === 'active';
              if (userStatusFilter === 'inactive') return m.status === 'inactive' || m.status === 'on_leave';
              return true;
            });

            return (
            <div className="space-y-8">
              <TeamSummary members={members} />
              <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
                <div className="flex flex-col gap-4 mb-8">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-black text-slate-900 uppercase tracking-tighter text-left">Diretório Global de Usuários</h2>
                      <p className="text-xs text-slate-500 font-medium mt-1">
                        {accessedSupportersCount} {accessedSupportersCount === 1 ? 'padrinho/mantenedor já se cadastrou e acessou' : 'padrinhos e mantenedores já se cadastraram e acessaram'} o site.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <div className="relative">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Buscar por nome ou e-mail..."
                          className="pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-400 w-full sm:w-64"
                        />
                      </div>
                      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setUserFilter('all')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${userFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                          Todos ({members.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setUserFilter('supporters')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${userFilter === 'supporters' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                          Padrinhos & Mantenedores ({supporterMembers.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setUserFilter('team')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${userFilter === 'team' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                          Equipe ({internalMembers.length})
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Filtro pela Área de Status (Cadastro e Acesso ao Site) */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
                      Filtrar por Status:
                    </span>
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${userStatusFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                    >
                      Todos Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter('site_accessed')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${userStatusFilter === 'site_accessed' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'}`}
                    >
                      Cadastrados e Acessaram o Site ({accessedAllCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter('registered_only')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${userStatusFilter === 'registered_only' ? 'bg-sky-600 text-white border-sky-600' : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'}`}
                    >
                      Cadastrados (Sem Acesso) ({registeredOnlyCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter('not_registered')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${userStatusFilter === 'not_registered' ? 'bg-amber-600 text-white border-amber-600' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}
                    >
                      Aguardando Cadastro ({notRegisteredCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter('inactive')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${userStatusFilter === 'inactive' ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'}`}
                    >
                      Inativos / Licença
                    </button>
                  </div>
                </div>
                <TeamList 
                  members={filteredMembers} 
                  onEdit={handleEditMember}
                  onDelete={handleDeleteMember}
                  onResendInvite={handleResendInvite}
                  onQuickRoleChange={handleQuickRoleChange}
                />
              </div>
            </div>
            );
          })()}

          {activeTab === 'user-categories' && (
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
              <UserCategorySettings />
            </div>
          )}

          {activeTab === 'local-projects' && (
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
              <LocalProjectsSettings />
            </div>
          )}

          {activeTab === 'general' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-1 space-y-8">
                <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50 flex flex-col items-center text-center group">
                  <div className="relative mb-6">
                    <div className="w-32 h-32 rounded-[2.5rem] bg-slate-50 flex items-center justify-center p-6 border-2 border-slate-100 shadow-inner group-hover:scale-105 transition-transform duration-500 overflow-hidden">
                      <Globe className="text-slate-200" size={60} />
                    </div>
                    <button className="absolute -bottom-2 -right-2 p-3 bg-slate-900 text-white rounded-2xl shadow-xl hover:bg-slate-800 transition-colors border-4 border-white active:scale-90">
                      <Camera size={20} />
                    </button>
                  </div>
                  <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">{orgInfo.name}</h3>
                  <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1">Organização Global</p>
                  <div className="w-full mt-8 pt-8 border-t border-slate-50 space-y-4 text-left">
                    <div className="flex items-center gap-3 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer group/link">
                      <div className="p-2 bg-slate-50 rounded-xl group-hover/link:bg-slate-100"><ExternalLink size={16} /></div>
                      <span className="text-xs font-bold uppercase tracking-wider truncate">{orgInfo.website}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-500 hover:text-slate-900 transition-colors">
                      <div className="p-2 bg-slate-50 rounded-xl"><Mail size={16} /></div>
                      <span className="text-xs font-bold uppercase tracking-wider truncate">{orgInfo.email}</span>
                    </div>
                  </div>
                </div>
                <div className="bg-slate-900 rounded-[2.5rem] p-10 shadow-2xl shadow-slate-200 overflow-hidden relative group">
                  <div className="relative z-10 text-white">
                    <h4 className="text-sm font-black uppercase tracking-widest mb-4">Informações Legais</h4>
                    <div className="space-y-6">
                      <div className="text-left">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Telefone Principal</p>
                        <p className="font-bold text-lg tracking-tight">{orgInfo.phone}</p>
                      </div>
                      <div className="text-left">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Endereço Sede</p>
                        <p className="text-sm font-medium leading-relaxed text-slate-200">{orgInfo.address}</p>
                      </div>
                    </div>
                  </div>
                  <Globe className="absolute -right-10 -bottom-10 text-white/5 group-hover:text-white/10 transition-colors" size={200} />
                </div>
              </div>
              <div className="lg:col-span-2 space-y-8">
                <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
                  <div className="flex items-center justify-between mb-8 px-2 flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                      <Globe className="text-slate-900" size={24} />
                      <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">Perfil da Organização</h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveOrganization}
                      disabled={isSavingOrg}
                      className="flex items-center gap-2 px-6 py-3 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold rounded-2xl transition-all shadow-lg shadow-slate-900/20 text-xs uppercase tracking-wider disabled:opacity-50"
                    >
                      {isSavingOrg ? (
                        <>
                          <Loader2 className="animate-spin" size={16} />
                          <span>Salvando...</span>
                        </>
                      ) : orgSaveSuccess ? (
                        <>
                          <Check className="text-emerald-400" size={16} />
                          <span>Salvo com Sucesso!</span>
                        </>
                      ) : (
                        <>
                          <Save size={16} />
                          <span>Salvar Configurações</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Nome da Organização</label>
                      <input 
                        type="text" 
                        value={orgInfo.name} 
                        onChange={(e) => handleOrgChange('name', e.target.value)} 
                        className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Website</label>
                      <div className="relative group">
                        <LinkIcon className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input 
                          type="text" 
                          value={orgInfo.website} 
                          onChange={(e) => handleOrgChange('website', e.target.value)} 
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">E-mail Principal</label>
                      <div className="relative group">
                        <Mail className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input 
                          type="email" 
                          value={orgInfo.email} 
                          onChange={(e) => handleOrgChange('email', e.target.value)} 
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Telefone Principal</label>
                      <input 
                        type="text" 
                        value={orgInfo.phone} 
                        onChange={(e) => handleOrgChange('phone', e.target.value)} 
                        className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Endereço da Sede</label>
                      <div className="relative group">
                        <MapPin className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input 
                          type="text" 
                          value={orgInfo.address} 
                          onChange={(e) => handleOrgChange('address', e.target.value)} 
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Idioma Padrão</label>
                      <select 
                        value={orgInfo.locale}
                        onChange={(e) => handleOrgChange('locale', e.target.value)}
                        className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none appearance-none cursor-pointer"
                      >
                        <option value="pt-BR">Português (Brasil)</option>
                        <option value="en-US">English (US)</option>
                        <option value="es">Español</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Fuso Horário</label>
                      <select 
                        value={orgInfo.timezone}
                        onChange={(e) => handleOrgChange('timezone', e.target.value)}
                        className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none appearance-none cursor-pointer"
                      >
                        <option value="America/Sao_Paulo">Brasília (GMT-3)</option>
                        <option value="Africa/Maputo">Moçambique (GMT+2)</option>
                        <option value="UTC">UTC (Universal)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2 pt-4 mt-2 border-t border-slate-100">
                      <h4 className="text-sm font-black text-slate-900 uppercase tracking-tighter">Redes Sociais (Rodapé do Site)</h4>
                      <p className="text-xs text-slate-400 font-medium mt-0.5">
                        Configure os links exibidos no rodapé público. Deixe em branco para ocultar o ícone.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Instagram</label>
                      <div className="relative group">
                        <Instagram className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input
                          type="url"
                          placeholder="https://instagram.com/yahhope"
                          value={orgInfo.instagram_url ?? ''}
                          onChange={(e) => handleOrgChange('instagram_url', e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">YouTube</label>
                      <div className="relative group">
                        <Youtube className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input
                          type="url"
                          placeholder="https://youtube.com/@yahhope"
                          value={orgInfo.youtube_url ?? ''}
                          onChange={(e) => handleOrgChange('youtube_url', e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Facebook</label>
                      <div className="relative group">
                        <Facebook className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input
                          type="url"
                          placeholder="https://facebook.com/yahhope"
                          value={orgInfo.facebook_url ?? ''}
                          onChange={(e) => handleOrgChange('facebook_url', e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">LinkedIn</label>
                      <div className="relative group">
                        <Linkedin className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-slate-900" size={18} />
                        <input
                          type="url"
                          placeholder="https://linkedin.com/company/yahhope"
                          value={orgInfo.linkedin_url ?? ''}
                          onChange={(e) => handleOrgChange('linkedin_url', e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="bg-slate-900 rounded-[2.5rem] p-10 text-white shadow-2xl shadow-slate-200 overflow-hidden relative group">
                  <div className="relative z-10">
                    <h4 className="text-sm font-black uppercase tracking-widest mb-4">Informação do Sistema</h4>
                    <p className="text-slate-400 text-xs font-bold leading-relaxed">
                      Este painel centraliza as configurações globais da sua instância YAH Hope.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ProjectModal isOpen={isProjectModalOpen} onClose={() => setIsProjectModalOpen(false)} onSave={handleSaveProject} />
      {selectedProject && <ProjectDetails project={selectedProject} onClose={() => setSelectedProject(null)} onUpdateProject={handleUpdateProject} />}
      <TeamMemberModal 
        isOpen={isUserModalOpen} 
        onClose={() => {
          setIsUserModalOpen(false);
          setSelectedMember(null);
        }} 
        onSave={handleSaveMember}
        editingMember={selectedMember}
      />
    </div>
  );
}
