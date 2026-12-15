import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera, Search, CheckCircle2, AlertCircle, Package, User, Mail, Phone, MapPin, Calendar } from 'lucide-react';
import {
  KitDistribution,
  buildWhatsAppUrl,
  findDistributionByQrToken,
  markKitAsDelivered,
} from '../../services/productKitsService';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserName: string;
  currentUserId?: string;
  onDelivered: (updated: KitDistribution) => void;
}

export function QrScannerModal({
  isOpen,
  onClose,
  currentUserName,
  currentUserId,
  onDelivered,
}: QrScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [foundItem, setFoundItem] = useState<KitDistribution | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const readerElementId = 'yah-kit-qr-reader';

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setFoundItem(null);
      setLookupError(null);
      setSuccessMsg(null);
      setManualCode('');
      setCameraError(null);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const handleLookup = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;
    setLoadingLookup(true);
    setLookupError(null);
    setSuccessMsg(null);
    try {
      const result = await findDistributionByQrToken(trimmed);
      if (!result) {
        setFoundItem(null);
        setLookupError(`Nenhum registro encontrado para o código "${trimmed}".`);
      } else {
        setFoundItem(result);
        setManualCode(result.qr_code_token);
        await stopCamera();
      }
    } catch (err: any) {
      setLookupError(err?.message || 'Erro ao buscar QR Code.');
    } finally {
      setLoadingLookup(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setLookupError(null);
    setSuccessMsg(null);
    try {
      await stopCamera();
      const html5QrCode = new Html5Qrcode(readerElementId);
      scannerRef.current = html5QrCode;
      setCameraActive(true);
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          handleLookup(decodedText);
        },
        () => {
          // Ignore frame decode errors
        }
      );
    } catch (err: any) {
      setCameraActive(false);
      setCameraError(
        err?.message ||
          'Não foi possível acessar a câmera. Verifique as permissões do navegador ou digite o código manualmente.'
      );
    }
  };

  const handleConfirmDelivery = async () => {
    if (!foundItem) return;
    setConfirming(true);
    setLookupError(null);
    try {
      const updated = await markKitAsDelivered(foundItem.id, currentUserName, currentUserId);
      setFoundItem(updated);
      setSuccessMsg(`Baixa realizada com sucesso para ${updated.full_name}!`);
      onDelivered(updated);
    } catch (err: any) {
      setLookupError(err?.message || 'Erro ao dar baixa no Kit.');
    } finally {
      setConfirming(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
              <Camera size={18} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Leitor de QR Code — Baixa de Kit</h3>
              <p className="text-xs text-slate-500">Escaneie com a câmera ou digite o código YAH-KIT</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Scanner Area */}
          <div className="space-y-3">
            <div
              id={readerElementId}
              className={`w-full rounded-2xl overflow-hidden bg-slate-900 ${
                cameraActive ? 'min-h-[260px]' : 'hidden'
              }`}
            />

            {!cameraActive && (
              <button
                type="button"
                onClick={startCamera}
                className="w-full py-3.5 px-4 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Camera size={18} />
                Abrir Câmera para Escanear QR Code
              </button>
            )}

            {cameraActive && (
              <button
                type="button"
                onClick={stopCamera}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                Pausar Câmera
              </button>
            )}

            {cameraError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{cameraError}</span>
              </div>
            )}
          </div>

          {/* Manual Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup(manualCode);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Ou digite o código (ex: YAH-KIT-ABCD1234)"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 font-mono uppercase"
            />
            <button
              type="submit"
              disabled={loadingLookup || !manualCode.trim()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Search size={16} />
              Buscar
            </button>
          </form>

          {lookupError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Result Card */}
          {foundItem && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <User size={16} className="text-slate-500" />
                    <h4 className="font-bold text-slate-900 text-base">{foundItem.full_name}</h4>
                  </div>
                  <span className="inline-block mt-1 font-mono text-xs px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                    {foundItem.qr_code_token}
                  </span>
                </div>

                {foundItem.status === 'delivered' ? (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    Já Retirado
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                    Pendente
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-600 pt-1">
                {foundItem.email && (
                  <div className="flex items-center gap-2">
                    <Mail size={13} className="text-slate-400" />
                    <a
                      href={`mailto:${foundItem.email}`}
                      className="hover:text-blue-600 hover:underline transition-colors"
                      title="Enviar e-mail"
                    >
                      {foundItem.email}
                    </a>
                  </div>
                )}
                {foundItem.phone && (
                  <div className="flex items-center gap-2">
                    <Phone size={13} className="text-slate-400" />
                    {buildWhatsAppUrl(foundItem.phone) ? (
                      <a
                        href={buildWhatsAppUrl(foundItem.phone)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-emerald-600 hover:underline transition-colors"
                        title="Abrir conversa no WhatsApp"
                      >
                        {foundItem.phone}
                      </a>
                    ) : (
                      <span>{foundItem.phone}</span>
                    )}
                  </div>
                )}
                {foundItem.address && (
                  <div className="flex items-center gap-2">
                    <MapPin size={13} className="text-slate-400" />
                    <span>{foundItem.address}</span>
                  </div>
                )}
                {foundItem.partner_since && (
                  <div className="flex items-center gap-2">
                    <Calendar size={13} className="text-slate-400" />
                    <span>
                      Parceiro(a) desde:{' '}
                      {new Date(foundItem.partner_since).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {foundItem.is_mantenedor && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                    Mantenedora
                  </span>
                )}
                {foundItem.is_padrinho && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700">
                    Padrinha
                  </span>
                )}
                {foundItem.is_esporadico && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                    Doação Esporádica
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5">
                <Package size={18} className="text-teal-600 shrink-0" />
                <div className="text-xs">
                  <div className="text-slate-400 font-medium">Kit atribuído</div>
                  <div className="font-bold text-slate-900">
                    {foundItem.kit?.name || 'Nenhum kit específico atribuído'}
                  </div>
                </div>
              </div>

              {foundItem.status === 'delivered' ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  Retirado em{' '}
                  <strong>
                    {foundItem.delivered_at
                      ? new Date(foundItem.delivered_at).toLocaleString('pt-BR')
                      : '-'}
                  </strong>
                  {foundItem.delivered_by ? ` por ${foundItem.delivered_by}` : ''}.
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmDelivery}
                  disabled={confirming}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <CheckCircle2 size={18} />
                  {confirming ? 'Registrando baixa...' : 'Confirmar Entrega (Dar Baixa)'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
