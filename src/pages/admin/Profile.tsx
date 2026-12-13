import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  User,
  Shield, 
  Bell, 
  Globe, 
  Mail, 
  Phone, 
  Camera, 
  Key, 
  Clock, 
  Smartphone, 
  SmartphoneNfc, 
  CheckCircle2, 
  AlertCircle,
  Save,
  Loader2,
  Trash2,
  Calendar,
  FileText,
  MapPin,
  AlertTriangle,
  X
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { uploadProfileAvatar } from '../../lib/imageUpload';

function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function isValidCpf(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  if (!digits) return true; // opcional se vazio
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(digits[i], 10) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== parseInt(digits[9], 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(digits[i], 10) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === parseInt(digits[10], 10);
}

export function Profile() {
  const { user, updateProfile, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  
  // Profile State
  const [profileInfo, setProfileInfo] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    birth_date: user?.birth_date || '',
    cpf: user?.cpf ? formatCpf(user.cpf) : '',
    address: user?.address || '',
    about: user?.about || '',
    avatar_url: user?.avatar_url || ''
  });

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Delete Account Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileInfo(prev => ({
        ...prev,
        name: user.name || prev.name,
        email: user.email || prev.email,
        phone: user.phone ?? prev.phone,
        birth_date: user.birth_date ?? prev.birth_date,
        cpf: user.cpf ? formatCpf(user.cpf) : prev.cpf,
        address: user.address ?? prev.address,
        about: user.about ?? prev.about,
        avatar_url: user.avatar_url ?? prev.avatar_url
      }));
    }
  }, [user]);

  // Notifications State
  const [notifications, setNotifications] = useState({
    system: { web: true, email: true, sms: false },
    financial: { web: true, email: true, sms: true },
    health: { web: true, email: false, sms: false }
  });

  const handleProfileChange = (field: string, value: string) => {
    if (field === 'cpf') {
      setProfileInfo(prev => ({ ...prev, cpf: formatCpf(value) }));
      return;
    }
    setProfileInfo(prev => ({ ...prev, [field]: value }));
  };

  const handleNotificationToggle = (category: keyof typeof notifications, channel: 'web' | 'email' | 'sms') => {
    setNotifications(prev => ({
      ...prev,
      [category]: { ...prev[category], [channel]: !prev[category][channel] }
    }));
  };

  // Handle Photo Compression & Upload
  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Por favor, selecione um arquivo de imagem válido (JPG, PNG, WEBP).');
      return;
    }

    try {
      setIsUploadingPhoto(true);
      setErrorMessage('');

      // Comprimir foto do perfil com Canvas (máximo 500x500 e alta taxa de compressão)
      const compressedAvatarUrl = await uploadProfileAvatar(file, user?.id || 'me');

      setProfileInfo(prev => ({ ...prev, avatar_url: compressedAvatarUrl }));

      // Salva imediatamente no perfil do usuário
      await updateProfile({
        avatar_url: compressedAvatarUrl
      });

      setSuccessMessage('Foto de perfil atualizada e comprimida com sucesso!');
      setTimeout(() => setSuccessMessage(''), 4000);
    } catch (err: any) {
      console.error('Erro ao comprimir e enviar foto:', err);
      setErrorMessage('Não foi possível processar a imagem. Tente novamente.');
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemovePhoto = async () => {
    try {
      setIsUploadingPhoto(true);
      setProfileInfo(prev => ({ ...prev, avatar_url: '' }));
      await updateProfile({ avatar_url: '' });
      setSuccessMessage('Foto de perfil removida.');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      setErrorMessage('Erro ao remover foto.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveChanges = async () => {
    const trimmedEmail = profileInfo.email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Por favor, informe um e-mail válido.');
      return;
    }

    if (profileInfo.cpf.trim() && !isValidCpf(profileInfo.cpf)) {
      setErrorMessage('O CPF informado não é válido. Verifique os dígitos.');
      return;
    }

    try {
      setIsSaving(true);
      setErrorMessage('');
      setSuccessMessage('');
      const result = await updateProfile({
        name: profileInfo.name.trim(),
        email: trimmedEmail,
        phone: profileInfo.phone.trim(),
        birth_date: profileInfo.birth_date || '',
        cpf: profileInfo.cpf.trim(),
        address: profileInfo.address.trim(),
        about: profileInfo.about.trim(),
        avatar_url: profileInfo.avatar_url
      });

      if (result.success) {
        if (result.emailConfirmationRequired) {
          setSuccessMessage('Perfil salvo! Enviamos um link de confirmação para o novo e-mail para concluir a alteração.');
        } else {
          setSuccessMessage('Perfil atualizado com sucesso!');
        }
        setTimeout(() => setSuccessMessage(''), 6000);
      } else {
        setErrorMessage(result.error || 'Ocorreu um erro ao atualizar os dados.');
      }
    } catch (err) {
      setErrorMessage('Erro ao salvar alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR') return;

    try {
      setIsDeletingAccount(true);
      setErrorMessage('');
      const res = await deleteAccount();
      if (res.success) {
        setIsDeleteModalOpen(false);
        navigate('/login', { replace: true });
      } else {
        setIsDeleteModalOpen(false);
        setErrorMessage(res.error || 'Não foi possível excluir a conta.');
      }
    } catch (err) {
      setIsDeleteModalOpen(false);
      setErrorMessage('Erro inesperado ao excluir a conta.');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <div className="animate-in fade-in duration-700">
      <div className="space-y-8">
        {/* Alerts */}
        {successMessage && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center gap-3 animate-in fade-in">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold flex items-center gap-3 animate-in fade-in">
            <AlertCircle size={18} className="text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tighter flex items-center gap-3">
              <div className="p-2 bg-slate-900 rounded-xl">
                <User className="text-white" size={24} />
              </div>
              Meu Perfil
            </h1>
            <p className="text-slate-500 mt-2 font-medium">Gerencie suas informações pessoais e foto de perfil.</p>
          </div>
          
          <button 
            onClick={handleSaveChanges}
            disabled={isSaving}
            className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-8 py-3.5 rounded-[1.25rem] font-bold flex items-center gap-2 transition-all active:scale-95 shadow-xl shadow-slate-200 w-full sm:w-auto justify-center cursor-pointer"
          >
            {isSaving ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
            <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 text-left">
          {/* Sidebar Info */}
          <div className="lg:col-span-1 space-y-8">
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50 flex flex-col items-center text-center group">
              <div className="relative mb-6">
                <div className="w-32 h-32 rounded-[2.5rem] bg-slate-100 flex items-center justify-center text-slate-700 border-2 border-slate-200 shadow-inner group-hover:scale-105 transition-transform duration-500 overflow-hidden font-black text-4xl relative">
                  {profileInfo.avatar_url ? (
                    <img 
                      src={profileInfo.avatar_url} 
                      alt={profileInfo.name} 
                      className="w-full h-full object-cover" 
                    />
                  ) : user?.avatar_url ? (
                    <img 
                      src={user.avatar_url} 
                      alt={profileInfo.name} 
                      className="w-full h-full object-cover" 
                    />
                  ) : (
                    <span>{profileInfo.name?.charAt(0) || user?.name?.charAt(0) || 'U'}</span>
                  )}

                  {isUploadingPhoto && (
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex flex-col items-center justify-center text-white text-xs font-bold gap-1">
                      <Loader2 size={24} className="animate-spin text-white" />
                      <span>Comprimindo...</span>
                    </div>
                  )}
                </div>

                {/* Hidden File Input */}
                <input 
                  type="file"
                  ref={fileInputRef}
                  onChange={handlePhotoSelect}
                  accept="image/jpeg,image/png,image/webp,image/jpg"
                  className="hidden"
                />

                <div className="absolute -bottom-2 -right-2 flex items-center gap-1">
                  <button 
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingPhoto}
                    title="Adicionar ou trocar foto de perfil (comprimida automaticamente)"
                    className="p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl shadow-xl transition-all border-4 border-white active:scale-90 cursor-pointer"
                  >
                    <Camera size={18} />
                  </button>

                  {(profileInfo.avatar_url || user?.avatar_url) && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      title="Remover foto de perfil"
                      className="p-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-lg transition-all border-2 border-white active:scale-90 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-3 py-1 rounded-full mb-2">
                  Compressão Automática Ativa
                </span>
                <p className="text-[10px] text-slate-400 max-w-[200px] leading-tight mb-4">
                  Clique na câmera para enviar sua foto. O sistema comprime e otimiza a imagem em alta velocidade.
                </p>
              </div>

              <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">{profileInfo.name}</h3>
              <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1">{user?.role || 'Usuário'}</p>
              
              <div className="w-full mt-6 pt-6 border-t border-slate-50 space-y-4">
                <div className="flex items-center gap-3 text-slate-500">
                  <div className="p-2 bg-slate-50 rounded-xl"><Mail size={16} /></div>
                  <span className="text-xs font-bold tracking-wider truncate">{profileInfo.email}</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 rounded-[2.5rem] p-10 text-white shadow-2xl shadow-slate-200 space-y-6">
              <div className="p-4 bg-white/10 rounded-2xl w-fit">
                <Shield size={28} />
              </div>
              <div>
                <h4 className="text-lg font-black uppercase tracking-tighter">Status de Segurança</h4>
                <p className="text-slate-400 text-sm mt-2 font-medium leading-relaxed">
                  Sua conta está protegida com autenticação em duas etapas.
                </p>
              </div>
              <div className="pt-6 border-t border-white/5 space-y-4">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                  <span>Força da Senha</span>
                  <span className="text-emerald-400">Excelente</span>
                </div>
                <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 w-[92%]"></div>
                </div>
              </div>
            </div>
          </div>

          {/* Settings Content */}
          <div className="lg:col-span-2 space-y-8 text-left">
            {/* Basic Info */}
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-6 sm:p-10 shadow-2xl shadow-slate-200/50">
              <div className="flex items-center gap-3 mb-8 px-2">
                <User className="text-slate-900" size={24} />
                <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">Informações Básicas</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Nome Completo</label>
                  <input 
                    type="text" 
                    value={profileInfo.name} 
                    onChange={(e) => handleProfileChange('name', e.target.value)} 
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2 flex items-center gap-1.5">
                    <Mail size={12} /> E-mail
                  </label>
                  <input 
                    type="email" 
                    value={profileInfo.email} 
                    onChange={(e) => handleProfileChange('email', e.target.value)}
                    placeholder="seu@email.com"
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                  <p className="text-[10px] text-slate-400 ml-2">Ao alterar o e-mail, um link de confirmação será enviado para o novo endereço.</p>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2 flex items-center gap-1.5">
                    <Phone size={12} /> Telefone / WhatsApp
                  </label>
                  <input 
                    type="tel" 
                    placeholder="+55 (11) 99999-9999"
                    value={profileInfo.phone} 
                    onChange={(e) => handleProfileChange('phone', e.target.value)} 
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2 flex items-center gap-1.5">
                    <Calendar size={12} /> Data de Nascimento
                  </label>
                  <input 
                    type="date" 
                    value={profileInfo.birth_date} 
                    onChange={(e) => handleProfileChange('birth_date', e.target.value)} 
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2 flex items-center gap-1.5">
                    <FileText size={12} /> CPF
                  </label>
                  <input 
                    type="text" 
                    inputMode="numeric"
                    maxLength={14}
                    placeholder="000.000.000-00"
                    value={profileInfo.cpf} 
                    onChange={(e) => handleProfileChange('cpf', e.target.value)} 
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2 flex items-center gap-1.5">
                    <MapPin size={12} /> Endereço
                  </label>
                  <input 
                    type="text" 
                    placeholder="Rua, número, bairro, cidade - UF, CEP"
                    value={profileInfo.address} 
                    onChange={(e) => handleProfileChange('address', e.target.value)} 
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none" 
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Sobre</label>
                  <textarea 
                    rows={3}
                    placeholder="Conte um pouco sobre você..."
                    value={profileInfo.about}
                    onChange={(e) => handleProfileChange('about', e.target.value)}
                    className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-slate-200 transition-all text-sm outline-none resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Notifications */}
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
              <div className="flex items-center gap-3 mb-8 px-2">
                <Bell className="text-slate-900" size={24} />
                <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">Notificações Diretas</h3>
              </div>
              
              <div className="space-y-12">
                {Object.entries(notifications).map(([category, channels]) => (
                  <div key={category} className="space-y-6 text-left">
                    <div className="flex items-center justify-between px-2">
                      <h4 className="font-bold text-slate-900 uppercase text-xs tracking-[0.2em]">
                        {category === 'system' ? 'Alertas do Sistema' : category === 'financial' ? 'Alertas Financeiros' : 'Alertas de Saúde'}
                      </h4>
                      <div className="h-px flex-1 bg-slate-50 ml-4"></div>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {Object.entries(channels).map(([channel, enabled]) => (
                        <div 
                          key={channel}
                          onClick={() => handleNotificationToggle(category as any, channel as any)}
                          className={`p-6 rounded-3xl border-2 transition-all cursor-pointer flex flex-col items-center gap-4 group ${
                            enabled ? 'bg-white border-slate-100 shadow-lg shadow-slate-100' : 'bg-slate-50 border-transparent'
                          }`}
                        >
                          <div className={`p-4 rounded-2xl transition-all ${
                            enabled ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-400'
                          }`}>
                            {channel === 'web' ? <Globe size={20} /> : channel === 'email' ? <Mail size={20} /> : <Smartphone size={20} />}
                          </div>
                          <div className="text-center">
                            <p className="font-black text-slate-900 uppercase text-[10px] tracking-widest">
                              {channel === 'web' ? 'Navegador' : channel === 'email' ? 'E-mail' : 'SMS / Push'}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 mt-0.5">{enabled ? 'ATIVADO' : 'DESATIVADO'}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Security */}
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-10 shadow-2xl shadow-slate-200/50">
              <div className="flex items-center gap-3 mb-8 px-2">
                <Shield className="text-slate-900" size={24} />
                <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">Segurança & Acesso</h3>
              </div>
              
              <div className="space-y-6 text-left">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-8 bg-slate-50 rounded-[2rem] border-2 border-transparent">
                  <div className="flex items-center gap-5">
                    <div className="p-4 bg-slate-200 text-slate-500 rounded-2xl">
                      <Key size={24} />
                    </div>
                    <div className="text-left">
                      <p className="font-black text-slate-900 text-sm uppercase tracking-widest">Alterar Senha</p>
                      <p className="text-xs text-slate-400 font-bold uppercase mt-1 tracking-wider">Última alteração há 3 meses</p>
                    </div>
                  </div>
                  <button className="bg-white hover:bg-slate-900 hover:text-white text-slate-900 px-6 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all border border-slate-200 shadow-sm active:scale-95">Gerenciar</button>
                </div>

                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-8 bg-emerald-50 rounded-[2rem] border-2 border-emerald-100">
                  <div className="flex items-center gap-5">
                    <div className="p-4 bg-emerald-500 text-white rounded-2xl shadow-lg shadow-emerald-200">
                      <SmartphoneNfc size={24} />
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-2">
                        <p className="font-black text-emerald-900 text-sm uppercase tracking-widest">Autenticação 2FA</p>
                        <span className="bg-emerald-200 text-emerald-700 px-2 py-0.5 rounded text-[8px] font-black tracking-widest">ATIVADO</span>
                      </div>
                      <p className="text-xs text-emerald-600/70 font-bold uppercase mt-1 tracking-wider">Proteção extra por aplicativo</p>
                    </div>
                  </div>
                  <button className="bg-white text-emerald-700 px-6 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all border border-emerald-100 shadow-sm active:scale-95">Configurar</button>
                </div>

                {/* Session History */}
                <div className="mt-8 pt-8 border-t border-slate-50">
                  <div className="flex items-center gap-3 mb-6">
                    <Clock className="text-slate-400" size={18} />
                    <h4 className="font-bold text-slate-900 uppercase text-xs tracking-[0.2em]">Sessões Ativas</h4>
                  </div>
                  
                  <div className="divide-y divide-slate-50">
                    {[1, 2].map(i => (
                      <div key={i} className="py-4 flex items-center justify-between group first:pt-0 last:pb-0">
                        <div className="flex items-center gap-4">
                          <div className="p-2 bg-slate-50 text-slate-400 rounded-lg group-hover:bg-slate-100 transition-colors">
                            <Smartphone size={16} />
                          </div>
                          <div className="text-left">
                            <p className="font-bold text-slate-900 text-xs">MacBook Pro - São Paulo, BR</p>
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Safari • {i === 1 ? 'Atual' : 'Há 2 dias'}</p>
                          </div>
                        </div>
                        {i === 1 ? <CheckCircle2 size={16} className="text-emerald-500" /> : <button className="text-[10px] font-black text-slate-300 hover:text-red-500 uppercase tracking-widest transition-colors">Sair</button>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Danger Zone - Delete Account */}
            <div className="bg-rose-50/70 rounded-[2.5rem] border border-rose-200 p-6 sm:p-10 shadow-xl shadow-rose-100/40">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="p-3.5 bg-rose-100 text-rose-600 rounded-2xl shrink-0">
                    <AlertTriangle size={24} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-rose-950 uppercase tracking-tighter">Excluir Minha Conta</h3>
                    <p className="text-xs text-rose-800/80 font-medium mt-1 leading-relaxed max-w-xl">
                      Ao excluir sua conta, seus dados de perfil e acesso ao sistema serão removidos permanentemente. Esta ação não pode ser desfeita.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText('');
                    setIsDeleteModalOpen(true);
                  }}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-6 py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-rose-200 active:scale-95 shrink-0 cursor-pointer flex items-center gap-2"
                >
                  <Trash2 size={16} />
                  <span>Excluir Conta</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-100 space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-rose-100 text-rose-600 rounded-2xl">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h4 className="font-black text-slate-900 text-lg leading-tight">Confirmar exclusão da conta</h4>
                  <p className="text-xs text-slate-500 mt-0.5">Ação permanente e irreversível</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeletingAccount && setIsDeleteModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Tem certeza de que deseja excluir sua conta (<strong className="text-slate-900">{user?.email}</strong>)? Todos os seus dados de acesso serão apagados permanentemente.
            </p>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">
                Digite <span className="text-rose-600">EXCLUIR</span> para confirmar
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="EXCLUIR"
                disabled={isDeletingAccount}
                className="w-full bg-slate-50 border-2 border-slate-200 focus:border-rose-400 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 outline-none transition-colors"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteModalOpen(false)}
                className="px-5 py-3 rounded-xl font-bold text-xs text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR'}
                onClick={handleDeleteAccount}
                className="px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-all flex items-center gap-2 cursor-pointer"
              >
                {isDeletingAccount ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                <span>{isDeletingAccount ? 'Excluindo...' : 'Excluir Permanentemente'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
