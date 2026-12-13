import React, { useEffect, useState } from 'react';
import { Package, CheckCircle2, Clock, QrCode } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { KitDistribution, listMyKitDistributions } from '../../services/productKitsService';
import { QrCodeDisplay } from '../../components/common/QrCodeDisplay';
import { supabase } from '../../lib/supabase';

export function PortalKits() {
  const { user } = useAuth();
  const [kits, setKits] = useState<KitDistribution[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const data = await listMyKitDistributions(user.id, user.email);
        if (active) setKits(data);
      } catch (err) {
        console.warn('Erro ao carregar kits do apoiador:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();

    if (!user) return () => { active = false; };

    const channel = supabase
      .channel(`portal-kits-page-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kit_distributions' },
        () => {
          load();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.email]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
          <Package size={22} />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">Meus Kits & QR Code</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Apresente o QR Code abaixo para retirar o seu Kit da YAH Hope.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-400">
          Carregando seus Kits...
        </div>
      ) : kits.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
          <QrCode size={36} className="mx-auto text-slate-300" />
          <p className="font-bold text-slate-700 text-sm">Nenhum Kit disponível no momento</p>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Quando um Kit for liberado para o seu perfil de apoiador, o seu QR Code aparecerá aqui automaticamente.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {kits.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs flex flex-col sm:flex-row items-center gap-6"
            >
              <div className="shrink-0">
                <QrCodeDisplay
                  value={item.qr_code_token}
                  size={180}
                  showDownload
                  downloadFileName={`yah-hope-kit-${item.qr_code_token}.png`}
                />
              </div>

              <div className="flex-1 text-center sm:text-left space-y-3">
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                      item.status === 'delivered'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.status === 'delivered' ? (
                      <>
                        <CheckCircle2 size={14} />
                        Kit Retirado
                      </>
                    ) : (
                      <>
                        <Clock size={14} />
                        Disponível para Retirada
                      </>
                    )}
                  </span>

                  <h2 className="text-lg font-black text-slate-900 mt-2">
                    {item.kit?.name || 'Kit Especial YAH Hope'}
                  </h2>
                  {item.kit?.description && (
                    <p className="text-xs text-slate-500 mt-1">{item.kit.description}</p>
                  )}
                </div>

                <div className="inline-block font-mono text-xs font-bold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl">
                  Código: {item.qr_code_token}
                </div>

                {item.status === 'delivered' && item.delivered_at ? (
                  <p className="text-xs text-emerald-700">
                    Retirado em {new Date(item.delivered_at).toLocaleString('pt-BR')}
                    {item.delivered_by ? ` (Baixa por ${item.delivered_by})` : ''}.
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Mostre este QR Code para a nossa equipe na entrega para confirmar a retirada.
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
