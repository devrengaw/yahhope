import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeDisplayProps {
  value: string;
  size?: number;
  className?: string;
  showDownload?: boolean;
  downloadFileName?: string;
}

export function QrCodeDisplay({
  value,
  size = 200,
  className = '',
  showDownload = false,
  downloadFileName = 'qrcode-kit.png',
}: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) return;

    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch((err) => {
        console.error('Erro ao gerar QR Code:', err);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = downloadFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className={`inline-flex flex-col items-center gap-2 ${className}`}>
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR Code ${value}`}
          width={size}
          height={size}
          className="rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="rounded-xl border border-slate-200 bg-slate-100 animate-pulse"
        />
      )}
      {showDownload && dataUrl && (
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
        >
          <Download size={14} />
          Baixar QR Code
        </button>
      )}
    </div>
  );
}
