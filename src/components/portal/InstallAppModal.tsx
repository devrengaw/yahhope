import React, { useEffect, useState } from 'react';
import {
  X,
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  Download,
  CheckCircle2,
  Copy,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  detectDevicePlatform,
  getPwaInstallState,
  subscribePwaInstall,
  triggerNativeInstallPrompt,
} from '../../lib/pwaInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function InstallAppModal({ isOpen, onClose }: InstallAppModalProps) {
  const { tr } = useLanguage();
  const device = detectDevicePlatform();

  const [installState, setInstallState] = useState(getPwaInstallState);
  const [activeTab, setActiveTab] = useState<'ios' | 'android'>(
    device.isAndroid ? 'android' : 'ios'
  );
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setInstallState(getPwaInstallState());
    return subscribePwaInstall(() => {
      setInstallState(getPwaInstallState());
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleNativeInstall = async () => {
    setInstalling(true);
    const outcome = await triggerNativeInstallPrompt();
    setInstalling(false);
    if (outcome === 'accepted') {
      setJustInstalled(true);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const showSafariTip =
    activeTab === 'ios' && (device.isInAppBrowser || (device.isIOS && !device.isSafari));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-modal-title"
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl border border-slate-200/80 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-6 py-5 text-white shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fechar', 'Close')}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>

          <div className="flex items-center gap-4 pr-10">
            <div className="w-14 h-14 rounded-2xl bg-white p-1.5 shadow-lg shrink-0 ring-2 ring-[#F49853]/40">
              <img
                src="/icon-192.png"
                alt="YAH Hope"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-gotham-bold uppercase tracking-wider text-[#F49853]">
                <Smartphone size={12} />
                {tr('Acesso Rápido no Celular', 'Quick Mobile Access')}
              </span>
              <h2
                id="install-app-modal-title"
                className="text-lg sm:text-xl font-heading font-black leading-tight mt-0.5"
              >
                {tr('Salvar YAH Hope como App', 'Save YAH Hope as an App')}
              </h2>
              <p className="text-xs text-slate-300 font-gotham-light mt-1">
                {tr(
                  'Tenha o Portal do Mantenedor na tela inicial do seu celular sem precisar baixar na loja.',
                  'Keep the Supporter Portal on your phone home screen with no app store needed.'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Sucesso após instalação nativa */}
          {(justInstalled || installState.isInstalled) && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-1">
                <p className="font-gotham-bold">
                  {tr('App instalado com sucesso!', 'App installed successfully!')}
                </p>
                <p className="font-gotham-light text-emerald-800">
                  {tr(
                    'O ícone da YAH Hope foi adicionado à tela inicial do seu aparelho.',
                    'The YAH Hope icon has been added to your device home screen.'
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Instalação com 1 toque (quando o navegador suporta beforeinstallprompt) */}
          {installState.canPromptInstall && !justInstalled && (
            <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 border border-orange-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F49853] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Download size={18} />
                </div>
                <div className="text-xs">
                  <p className="font-gotham-bold text-slate-900">
                    {tr('Instalação rápida disponível', 'One-tap install available')}
                  </p>
                  <p className="text-slate-600 font-gotham-light mt-0.5">
                    {tr(
                      'Seu navegador permite adicionar o app automaticamente com apenas um toque.',
                      'Your browser supports adding the app automatically in a single tap.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleNativeInstall}
                disabled={installing}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#F49853] to-orange-500 hover:from-[#e0853d] hover:to-orange-600 text-white font-gotham-bold text-xs uppercase tracking-wider shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
              >
                <Download size={15} />
                <span>
                  {installing
                    ? tr('Instalando...', 'Installing...')
                    : tr('Instalar App Agora', 'Install App Now')}
                </span>
              </button>
            </div>
          )}

          {/* Seletor de aparelho: iPhone (iOS) / Android */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className={`py-2.5 px-3 rounded-xl text-xs font-gotham-bold transition-all cursor-pointer ${
                  activeTab === 'ios'
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                iPhone / iPad (iOS)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`py-2.5 px-3 rounded-xl text-xs font-gotham-bold transition-all cursor-pointer ${
                  activeTab === 'android'
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Android (Chrome)
              </button>
            </div>

            {/* Aviso caso esteja no Instagram/WhatsApp ou navegador diferente do Safari no iPhone */}
            {showSafariTip && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5">
                <AlertCircle size={17} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 space-y-2 flex-1">
                  <p className="font-gotham-medium leading-relaxed">
                    {tr(
                      'No iPhone, para salvar como app, abra esta página no navegador Safari.',
                      'On iPhone, to save as an app, please open this page in Safari.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-gotham-bold text-[11px] hover:bg-amber-100/60 transition-colors cursor-pointer"
                  >
                    {copiedLink ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>
                      {copiedLink
                        ? tr('Link copiado!', 'Link copied!')
                        : tr('Copiar link para abrir no Safari', 'Copy link to open in Safari')}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Passo a passo iOS */}
            {activeTab === 'ios' ? (
              <ol className="space-y-3">
                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>{tr('Toque no botão Compartilhar', 'Tap the Share button')}</span>
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-blue-50 text-blue-600 border border-blue-200">
                        <Share size={13} />
                      </span>
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'Ele fica na barra inferior do Safari (um quadrado com uma seta apontando para cima).',
                        'Find it on the bottom bar of Safari (a square with an arrow pointing up).'
                      )}
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    2
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>{tr('Escolha "Adicionar à Tela de Início"', 'Select "Add to Home Screen"')}</span>
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-200/80 text-slate-700 border border-slate-300">
                        <PlusSquare size={13} />
                      </span>
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'Role a lista de opções para baixo até encontrar o ícone de "+" com esse nome.',
                        'Scroll down the share sheet until you see the "+" icon with this option.'
                      )}
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-[#F49853] text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    3
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900">
                      {tr('Toque em "Adicionar" no canto superior direito', 'Tap "Add" in the top-right corner')}
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'Pronto! O ícone da YAH Hope vai aparecer na tela inicial do seu iPhone como um aplicativo.',
                        'Done! The YAH Hope icon will appear on your iPhone home screen like an app.'
                      )}
                    </p>
                  </div>
                </li>
              </ol>
            ) : (
              /* Passo a passo Android */
              <ol className="space-y-3">
                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>{tr('Toque no menu do navegador', 'Tap the browser menu')}</span>
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-200/80 text-slate-700 border border-slate-300">
                        <MoreVertical size={13} />
                      </span>
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'São os três pontinhos no canto superior direito do Google Chrome.',
                        'Look for the three dots in the top-right corner of Google Chrome.'
                      )}
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    2
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>
                        {tr(
                          'Toque em "Instalar aplicativo" ou "Adicionar à tela inicial"',
                          'Tap "Install app" or "Add to Home screen"'
                        )}
                      </span>
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'O nome pode variar levemente dependendo da versão do Android ou do navegador.',
                        'The exact label may vary slightly depending on your Android version or browser.'
                      )}
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="w-8 h-8 rounded-xl bg-[#F49853] text-white font-heading font-black text-xs flex items-center justify-center shrink-0">
                    3
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-gotham-bold text-slate-900">
                      {tr('Confirme em "Instalar" ou "Adicionar"', 'Confirm by tapping "Install" or "Add"')}
                    </p>
                    <p className="font-gotham-light text-slate-600 leading-relaxed">
                      {tr(
                        'Pronto! O atalho da YAH Hope aparecerá junto aos seus aplicativos para acesso rápido.',
                        'Done! The YAH Hope shortcut will appear alongside your apps for quick access.'
                      )}
                    </p>
                  </div>
                </li>
              </ol>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-gotham-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
          >
            {tr('Entendi', 'Got it')}
          </button>
        </div>
      </div>
    </div>
  );
}
