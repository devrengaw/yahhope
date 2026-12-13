import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { isSpamOrMockUser } from '../utils/userCleanup';
import { fetchUserAccessOverrides, findUserAccessOverride } from '../lib/universityPermissions';

export type Role = 'ADMIN' | 'USER' | 'SPONSOR' | 'OBSERVER' | string;

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  permissions: string[];
  avatar?: string;
  avatar_url?: string;
  phone?: string;
  about?: string;
  birth_date?: string;
  cpf?: string;
  address?: string;
}

export interface ProfileUpdatePayload {
  name?: string;
  email?: string;
  phone?: string;
  avatar_url?: string;
  about?: string;
  birth_date?: string;
  cpf?: string;
  address?: string;
}

export interface ProfileUpdateResult {
  success: boolean;
  emailConfirmationRequired?: boolean;
  error?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  loginWithEmail: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: () => Promise<void>;
  registerWithEmail: (name: string, email: string, password?: string, consents?: { communication?: boolean; privacy?: boolean }) => Promise<{ success: boolean; error?: string }>;
  sendPasswordResetEmail: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  updateProfile: (updates: ProfileUpdatePayload) => Promise<ProfileUpdateResult>;
  deleteAccount: () => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const getPermissionsForRole = (role: Role) => {
  if (role === 'ADMIN') {
    return ['dashboard', 'patients', 'attendance', 'waiting-list', 'updates', 'inventory', 'visits', 'management', 'projects', 'finance', 'team', 'calendar', 'chat', 'blog', 'email-templates', 'impact-feed', 'messages', 'fundraising', 'local-projects', 'users', 'gifts', 'store', 'settings', 'nutrition-finance', 'futuro-universitario', 'fu:all'];
  }
  if (role === 'SPONSOR') {
    return ['portal'];
  }
  if (role === 'OBSERVER') {
    return ['patients'];
  }
  return ['dashboard', 'patients', 'attendance', 'waiting-list', 'inventory', 'management', 'atendimento', 'messages', 'updates', 'visits', 'portal'];
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check active session on load
    const initializeAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        await handleSessionUser(session.user);
      } else {
        setLoading(false);
      }
    };

    initializeAuth();

    // Listen for auth changes (e.g. login, logout, Google OAuth callback, email/profile update)
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session) {
        await handleSessionUser(session.user);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setLoading(false);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Sincroniza automaticamente permissões/acessos quando o usuário volta para a aba/app no celular ou computador
  useEffect(() => {
    if (!user?.id && !user?.email) return;

    const refreshAccessFromSettings = async () => {
      try {
        const overridesMap = await fetchUserAccessOverrides();
        const savedOverride = findUserAccessOverride(overridesMap, { id: user.id, email: user.email });
        if (savedOverride && Array.isArray(savedOverride.permissions)) {
          const nextRole = savedOverride.role ? (String(savedOverride.role).trim().toUpperCase() as Role) : user.role;
          const nextPerms = savedOverride.permissions.length > 0 ? savedOverride.permissions : getPermissionsForRole(nextRole);
          setUser(prev => {
            if (!prev) return prev;
            const sameRole = prev.role === nextRole;
            const samePerms = JSON.stringify(prev.permissions) === JSON.stringify(nextPerms);
            if (sameRole && samePerms) return prev;
            return {
              ...prev,
              role: nextRole,
              permissions: nextPerms,
            };
          });
        }
      } catch {
        // ignore
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshAccessFromSettings();
      }
    };

    window.addEventListener('focus', refreshAccessFromSettings);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', refreshAccessFromSettings);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user?.id, user?.email]);

  const handleSessionUser = async (authUser: any) => {
    try {
      // 1. Fetch user from our public.users table (by id or email) + overrides from site_settings
      const [{ data: publicUsersRows }, overridesMap] = await Promise.all([
        supabase
          .from('users')
          .select('*')
          .or(`id.eq.${authUser.id},email.ilike.${authUser.email}`),
        fetchUserAccessOverrides()
      ]);

      const publicUser = Array.isArray(publicUsersRows) && publicUsersRows.length > 0
        ? (publicUsersRows.find(u => u.id === authUser.id) || publicUsersRows[0])
        : null;

      let finalUser = publicUser;

      // 2. If it doesn't exist, auto-register them (unless identified as bot/spam)
      if (!publicUser) {
        const candidateName = authUser.user_metadata?.full_name || authUser.email.split('@')[0];
        if (isSpamOrMockUser({ name: candidateName, email: authUser.email })) {
          await supabase.auth.signOut();
          setUser(null);
          setLoading(false);
          return;
        }

        // Special case: if the email is the admin email, give them ADMIN role automatically
        const isMasterAdmin = authUser.email.toLowerCase() === 'contato@yahhope.com';
        const preSavedOverride = findUserAccessOverride(overridesMap, { id: authUser.id, email: authUser.email });
        
        const newUser = {
          id: authUser.id,
          name: preSavedOverride?.name || candidateName,
          email: authUser.email,
          role: isMasterAdmin ? 'ADMIN' : (preSavedOverride?.role || authUser.user_metadata?.role || 'SPONSOR')
        };

        const { data: insertedUser, error: insertError } = await supabase
          .from('users')
          .insert(newUser)
          .select()
          .single();

        if (insertError) {
          console.error("Error creating public user:", insertError);
          finalUser = newUser;
        } else {
          finalUser = insertedUser;
        }
      } else if (publicUser.id !== authUser.id) {
        // If the email exists but the ID is different (e.g. they deleted and recreated auth user)
        // We should update the public.users record with the new auth ID
        const { data: updatedUser, error: updateError } = await supabase
          .from('users')
          .update({ id: authUser.id })
          .eq('email', publicUser.email)
          .select()
          .maybeSingle();
          
        if (!updateError && updatedUser) {
          finalUser = updatedUser;
        }
      }

      // 2.1 Sincroniza email se alterado no Auth e vincula retroativamente doações e apadrinhamentos
      if (finalUser?.id === authUser.id && authUser.email && finalUser.email?.toLowerCase() !== authUser.email.toLowerCase()) {
        supabase
          .from('users')
          .update({ email: authUser.email })
          .eq('id', authUser.id)
          .then(({ error: syncEmailErr }) => {
            if (!syncEmailErr) finalUser.email = authUser.email;
          });
      }

      if (finalUser?.email && finalUser?.id) {
        const cleanUserEmail = finalUser.email.toLowerCase().trim();
        Promise.all([
          supabase
            .from('donations')
            .update({ user_id: finalUser.id })
            .ilike('donor_email', cleanUserEmail)
            .is('user_id', null),
          supabase
            .from('sponsorships')
            .update({ sponsor_id: finalUser.id })
            .ilike('donor_email', cleanUserEmail)
            .is('sponsor_id', null)
        ]).catch(linkErr => console.warn('Aviso ao sincronizar doações do apoiador:', linkErr));
      }

      // 3. Build the User object for context (merging site_settings overrides + public.users + auth metadata)
      const savedOverride = findUserAccessOverride(overridesMap, {
        id: finalUser?.id || authUser.id,
        email: finalUser?.email || authUser.email,
      });

      const rawRole = savedOverride?.role || finalUser?.role || authUser.user_metadata?.role || 'SPONSOR';
      const roleStr = String(rawRole).trim().toUpperCase() as Role;
      const avatarImg = finalUser?.avatar_url || finalUser?.avatar || authUser.user_metadata?.avatar_url;
      const phoneVal = savedOverride?.phone || finalUser?.phone || authUser.user_metadata?.phone;
      const aboutVal = finalUser?.about || authUser.user_metadata?.about;
      const birthDateVal = finalUser?.birth_date || authUser.user_metadata?.birth_date;
      const cpfVal = finalUser?.cpf || authUser.user_metadata?.cpf;
      const addressVal = finalUser?.address || authUser.user_metadata?.address;

      const overridePerms = Array.isArray(savedOverride?.permissions) && savedOverride!.permissions!.length > 0
        ? savedOverride!.permissions!
        : null;
      const dbPerms = Array.isArray(finalUser?.permissions) && finalUser.permissions.length > 0
        ? finalUser.permissions
        : null;
      const metaPerms = Array.isArray(authUser?.user_metadata?.permissions) && authUser.user_metadata.permissions.length > 0
        ? authUser.user_metadata.permissions
        : null;

      const resolvedPermissions = overridePerms || dbPerms || metaPerms || getPermissionsForRole(roleStr);

      const contextUser: User = {
        id: finalUser?.id || authUser.id,
        name: savedOverride?.name || finalUser?.name || authUser.user_metadata?.full_name || authUser.email,
        email: authUser.email || finalUser?.email,
        role: roleStr,
        permissions: resolvedPermissions,
        avatar: avatarImg || (finalUser?.name ? finalUser.name[0].toUpperCase() : 'U'),
        avatar_url: avatarImg || undefined,
        phone: phoneVal || undefined,
        about: aboutVal || undefined,
        birth_date: birthDateVal || undefined,
        cpf: cpfVal || undefined,
        address: addressVal || undefined
      };

      setUser(contextUser);

      // 4. Registra silenciosamente o acesso autenticado ao site em site_settings (user_site_access_v1)
      // para que a Área de Usuários exiba padrinhos e mantenedores que já se cadastraram e acessaram o site.
      if (contextUser.email) {
        const cleanAccessEmail = contextUser.email.toLowerCase().trim();
        const sessionTrackKey = `yahhope_site_access_logged_${cleanAccessEmail}`;
        if (!sessionStorage.getItem(sessionTrackKey)) {
          sessionStorage.setItem(sessionTrackKey, '1');
          const nowIso = new Date().toISOString();
          (async () => {
            try {
              const { data: existingRow } = await supabase
                .from('site_settings')
                .select('value')
                .eq('key', 'user_site_access_v1')
                .maybeSingle();

              const currentMap = (existingRow?.value && typeof existingRow.value === 'object')
                ? { ...(existingRow.value as Record<string, any>) }
                : {};

              const prevEntry = currentMap[cleanAccessEmail] || {};
              currentMap[cleanAccessEmail] = {
                id: contextUser.id,
                email: cleanAccessEmail,
                name: contextUser.name,
                role: contextUser.role,
                phone: contextUser.phone || prevEntry.phone || undefined,
                registered_at: prevEntry.registered_at || authUser.created_at || nowIso,
                last_access_at: authUser.last_sign_in_at || nowIso,
                access_count: (Number(prevEntry.access_count) || 0) + 1
              };

              await supabase.from('site_settings').upsert(
                {
                  key: 'user_site_access_v1',
                  value: currentMap,
                  updated_at: nowIso
                },
                { onConflict: 'key' }
              );
            } catch {
              // Silencioso: nunca bloqueia o login
            }
          })();
        }
      }
    } catch (err) {
      console.error("Error handling session user:", err);
      alert('Erro interno ao carregar perfil do usuário.');
    } finally {
      setLoading(false);
    }
  };

  const loginWithEmail = async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
    if (!password) return { success: false, error: 'Por favor, informe sua senha.' };
    const { error } = await supabase.auth.signInWithPassword({ 
      email: email.trim().toLowerCase(), 
      password 
    });
    if (error) {
      if (error.message.includes('Email not confirmed')) {
        return { 
          success: false, 
          error: 'E-mail não confirmado! Para fazer login, clique no link de confirmação que enviamos para o seu e-mail.' 
        };
      }
      if (error.message.includes('Invalid login credentials')) {
        return { 
          success: false, 
          error: 'E-mail ou senha incorretos. Verifique os dados digitados.' 
        };
      }
      return { success: false, error: error.message };
    }
    return { success: true };
  };

  const loginWithGoogle = async (): Promise<void> => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: 'https://www.googleapis.com/auth/calendar.events',
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        }
      }
    });
  };

  const registerWithEmail = async (
    name: string, 
    email: string, 
    password?: string,
    consents?: { communication?: boolean; privacy?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!password) return { success: false, error: 'Por favor, informe uma senha.' };
    if (isSpamOrMockUser({ name, email })) {
      return { success: false, error: 'Por favor, informe seu nome completo válido.' };
    }
    
    // Create the user in Supabase Auth
    const cleanEmail = email.trim().toLowerCase();
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: name,
          consent_communication: consents?.communication ?? false,
          consent_privacy: consents?.privacy ?? true
        },
        emailRedirectTo: `${window.location.origin}/portal/dashboard`
      }
    });

    if (authError) {
      console.error("Error signing up:", authError);
      if (authError.message?.toLowerCase().includes('already registered') || authError.message?.toLowerCase().includes('already been taken')) {
        return { success: false, error: 'Este e-mail já está cadastrado. Tente fazer login ou recuperar sua senha.' };
      }
      return { success: false, error: authError.message };
    }

    if (!authData.user) {
      return { success: false, error: 'Não foi possível criar o usuário no Supabase.' };
    }

    // Immediately insert into public.users as SPONSOR.
    // Auth Listener might also try to do this, but doing it here guarantees it before redirect.
    const userPayload: any = {
      id: authData.user.id,
      name,
      email: cleanEmail,
      role: 'SPONSOR'
    };
    if (consents) {
      userPayload.consent_communication = consents.communication ?? false;
      userPayload.consent_privacy = consents.privacy ?? true;
      userPayload.consent_date = new Date().toISOString();
    }

    const { error: dbError } = await supabase.from('users').insert(userPayload);

    if (dbError) {
      console.error("Error inserting public user on register:", dbError);
    }

    return { success: true };
  };

  const sendPasswordResetEmail = async (email: string): Promise<boolean> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/set-password`,
    });
    if (error) {
      console.error("Error sending reset password email:", error);
      return false;
    }
    return true;
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  const updateProfile = async (updates: ProfileUpdatePayload): Promise<ProfileUpdateResult> => {
    if (!user) return { success: false, error: 'Usuário não autenticado.' };

    let emailConfirmationRequired = false;
    let resolvedEmail = user.email;

    try {
      // 1. Se o e-mail foi alterado, solicitar atualização no Supabase Auth
      const normalizedNewEmail = updates.email?.trim().toLowerCase();
      const normalizedCurrentEmail = user.email?.trim().toLowerCase();

      if (normalizedNewEmail && normalizedNewEmail !== normalizedCurrentEmail) {
        const { data: emailAuthData, error: emailError } = await supabase.auth.updateUser({
          email: normalizedNewEmail
        });

        if (emailError) {
          return {
            success: false,
            error: emailError.message || 'Não foi possível atualizar o e-mail.'
          };
        }

        if (emailAuthData?.user?.email?.toLowerCase() === normalizedNewEmail) {
          resolvedEmail = normalizedNewEmail;
        } else {
          emailConfirmationRequired = true;
        }
      }

      // 2. Atualizar estado local imediatamente para UI responsiva
      setUser(prev => {
        if (!prev) return null;
        return {
          ...prev,
          name: updates.name !== undefined ? updates.name : prev.name,
          email: resolvedEmail,
          phone: updates.phone !== undefined ? updates.phone : prev.phone,
          avatar_url: updates.avatar_url !== undefined ? updates.avatar_url : prev.avatar_url,
          avatar: updates.avatar_url !== undefined ? updates.avatar_url : prev.avatar,
          about: updates.about !== undefined ? updates.about : prev.about,
          birth_date: updates.birth_date !== undefined ? updates.birth_date : prev.birth_date,
          cpf: updates.cpf !== undefined ? updates.cpf : prev.cpf,
          address: updates.address !== undefined ? updates.address : prev.address
        };
      });

      const dbPayload: Record<string, any> = {};
      if (updates.name !== undefined) dbPayload.name = updates.name;
      if (resolvedEmail !== user.email) dbPayload.email = resolvedEmail;
      if (updates.phone !== undefined) dbPayload.phone = updates.phone;
      if (updates.avatar_url !== undefined) {
        dbPayload.avatar_url = updates.avatar_url;
        dbPayload.avatar = updates.avatar_url;
      }
      if (updates.about !== undefined) dbPayload.about = updates.about;
      if (updates.birth_date !== undefined) dbPayload.birth_date = updates.birth_date || null;
      if (updates.cpf !== undefined) dbPayload.cpf = updates.cpf || null;
      if (updates.address !== undefined) dbPayload.address = updates.address || null;

      // 3. Atualizar tabela public.users (com fallback caso colunas extras ainda não tenham sido migradas)
      if (Object.keys(dbPayload).length > 0) {
        const { error } = await supabase
          .from('users')
          .update(dbPayload)
          .eq('id', user.id);

        if (error) {
          console.warn('Erro ao atualizar public.users com payload completo, tentando fallback:', error);
          const fallbackPayload: Record<string, any> = {};
          if (dbPayload.name !== undefined) fallbackPayload.name = dbPayload.name;
          if (dbPayload.email !== undefined) fallbackPayload.email = dbPayload.email;
          if (dbPayload.phone !== undefined) fallbackPayload.phone = dbPayload.phone;
          if (dbPayload.avatar_url !== undefined) {
            fallbackPayload.avatar_url = dbPayload.avatar_url;
            fallbackPayload.avatar = dbPayload.avatar;
          }
          if (dbPayload.about !== undefined) fallbackPayload.about = dbPayload.about;

          if (Object.keys(fallbackPayload).length > 0) {
            const { error: fallbackErr } = await supabase
              .from('users')
              .update(fallbackPayload)
              .eq('id', user.id);
            if (fallbackErr) {
              await supabase
                .from('users')
                .update(fallbackPayload)
                .eq('email', user.email);
            }
          }
        }
      }

      // 4. Atualizar user_metadata no Supabase Auth (garante persistência mesmo sem migração SQL)
      try {
        const metaUpdates: Record<string, any> = {};
        if (updates.name !== undefined) metaUpdates.full_name = updates.name;
        if (updates.avatar_url !== undefined) metaUpdates.avatar_url = updates.avatar_url;
        if (updates.phone !== undefined) metaUpdates.phone = updates.phone;
        if (updates.about !== undefined) metaUpdates.about = updates.about;
        if (updates.birth_date !== undefined) metaUpdates.birth_date = updates.birth_date;
        if (updates.cpf !== undefined) metaUpdates.cpf = updates.cpf;
        if (updates.address !== undefined) metaUpdates.address = updates.address;

        if (Object.keys(metaUpdates).length > 0) {
          await supabase.auth.updateUser({ data: metaUpdates });
        }
      } catch (metaErr) {
        console.warn('Could not update user metadata:', metaErr);
      }

      return { success: true, emailConfirmationRequired };
    } catch (err: any) {
      console.error('Error updating user profile:', err);
      return { success: false, error: err?.message || 'Erro ao atualizar perfil.' };
    }
  };

  const deleteAccount = async (): Promise<{ success: boolean; error?: string }> => {
    if (!user) return { success: false, error: 'Usuário não autenticado.' };

    try {
      const { data, error } = await supabase.functions.invoke('delete-user', {
        body: { id: user.id }
      });

      if (error || !data?.success) {
        // Fallback: se a Edge Function falhar por algum motivo, tenta deletar o registro em public.users via RLS
        const { error: rlsDeleteError } = await supabase
          .from('users')
          .delete()
          .eq('id', user.id);

        if (rlsDeleteError) {
          return {
            success: false,
            error: data?.error || error?.message || rlsDeleteError.message || 'Não foi possível excluir a conta.'
          };
        }
      }

      await supabase.auth.signOut();
      setUser(null);
      return { success: true };
    } catch (err: any) {
      console.error('Erro ao excluir conta:', err);
      return { success: false, error: err?.message || 'Erro inesperado ao excluir a conta.' };
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginWithEmail, loginWithGoogle, registerWithEmail, sendPasswordResetEmail, logout, updateProfile, deleteAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
