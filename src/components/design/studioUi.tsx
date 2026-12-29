/** Thành phần dùng chung của màn Bảng màu & Design system. */
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import { CVD_MATRIX, normHex, type Cvd, type Level } from '../../design/color';
import { erp } from '../erp/Erp';

export const LEVEL: Record<Level, { label: string; icon: React.ElementType; cls: string; text: string }> = {
  pass: { label: 'Đạt', icon: CheckCircle2, cls: 'text-emerald-800 bg-emerald-50 border-emerald-300', text: 'text-emerald-700' },
  warn: { label: 'Cần lưu ý', icon: AlertTriangle, cls: 'text-amber-800 bg-amber-50 border-amber-300', text: 'text-amber-700' },
  fail: { label: 'Chưa đạt', icon: XCircle, cls: 'text-rose-800 bg-rose-50 border-rose-300', text: 'text-rose-700' },
};
export const LevelTag: React.FC<{ level: Level }> = ({ level }) => {
  const { label, icon: Icon, cls } = LEVEL[level];
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-px rounded-[3px] border text-[11px] font-semibold whitespace-nowrap ${cls}`}>
      <Icon size={11} />
      {label}
    </span>
  );
};

export type Vision = 'normal' | Cvd;
export const VISIONS: { key: Vision; label: string }[] = [
  { key: 'normal', label: 'Mắt thường' },
  { key: 'deutan', label: 'Mù lục' },
  { key: 'protan', label: 'Mù đỏ' },
  { key: 'tritan', label: 'Mù lam' },
];
export const visionStyle = (v: Vision): React.CSSProperties => (v === 'normal' ? {} : { filter: `url(#cvd-${v})` });
/** Bộ lọc SVG mô phỏng mù màu — đặt 1 lần trên trang. */
export const VisionFilters: React.FC = () => (
  <svg width="0" height="0" className="absolute" aria-hidden="true">
    {(Object.keys(CVD_MATRIX) as Cvd[]).map((k) => (
      <filter key={k} id={`cvd-${k}`} colorInterpolationFilters="linearRGB">
        <feColorMatrix type="matrix" values={`${CVD_MATRIX[k].map((r) => `${r.join(' ')} 0 0`).join(' ')} 0 0 0 1 0`} />
      </filter>
    ))}
  </svg>
);

/** Ô nhập mã màu: gõ hex hoặc bấm ô màu để chọn. */
export const HexInput: React.FC<{ value: string; onChange: (hex: string) => void; label: string; disabled?: boolean; className?: string }> = ({ value, onChange, label, disabled, className = '' }) => {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const hex = normHex(text);
    if (hex) onChange(hex);
    setText(hex ?? value);
  };
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <input type="color" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={`Chọn màu ${label}`} className="w-8 h-8 p-0.5 rounded-[3px] border border-slate-300 bg-white cursor-pointer disabled:cursor-not-allowed shrink-0" />
      <input
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        aria-label={`Mã màu ${label}`}
        className={`${erp.input} w-[84px] uppercase tabular-nums`}
      />
    </span>
  );
};

export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }> = ({ title, onClose, children, footer }) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-[4px] border border-slate-300 shadow-xl w-full max-w-[480px] text-[13px] text-slate-800">
        <header className="flex items-center justify-between px-4 h-11 border-b border-slate-200">
          <h2 className="font-bold text-[#1e3a5f] text-[14px]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="w-8 h-8 grid place-items-center text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">{children}</div>
        <footer className="flex justify-end gap-2 px-4 py-3 border-t border-slate-200">{footer}</footer>
      </div>
    </div>
  );
};

/** Sao chép + báo kết quả thật (trình duyệt có thể chặn). */
export const copyText = async (text: string, say: (m: string) => void, done = `Đã sao chép ${text}`) => {
  try {
    await navigator.clipboard.writeText(text);
    say(done);
  } catch {
    say('Trình duyệt chặn sao chép — hãy bôi đen và chép tay');
  }
};
