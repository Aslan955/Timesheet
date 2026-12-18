/**
 * Soft — bộ giao diện theo màn Mục tiêu kinh doanh (D-35, 16/12/2026):
 * nền trang gradient xanh – tím – xanh lá, khung bo tròn 12px có tiêu đề dải màu, nút / tab / nhóm chọn dạng viên thuốc
 * (đang chọn tô gradient #3b82f6 → #7c3aed), ô nhập bo 10px viền sky, thẻ KPI số to có viền trên màu.
 * Dùng cùng ErpTitleBar / Tag của ./Erp. Bản gốc vẫn nằm trong BizTargetPage.tsx.
 */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { erp as baseErp } from './Erp';

export const SOFT_GRADIENT = 'bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]';
const SOFT_INPUT =
  'h-9 border border-sky-200 rounded-[10px] px-3 text-[13px] text-slate-800 bg-white outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 disabled:bg-slate-100 disabled:text-slate-500';

export const softErp = {
  ...baseErp,
  input: SOFT_INPUT,
  inputFull: `${SOFT_INPUT} w-full`,
  th: 'bg-gradient-to-b from-sky-50 to-sky-100 border border-sky-200 px-2.5 py-2 font-bold text-[#1e3a5f] text-[12px] whitespace-nowrap',
  td: 'border border-slate-100 px-2.5 py-1.5',
  tr: 'even:bg-sky-50/40 hover:bg-sky-100/60',
  totalRow: 'bg-amber-50 font-bold text-slate-800 [&>td]:border-amber-100',
  code: 'font-mono text-[#1d4ed8]',
};

/** Nền trang gradient. */
export const SoftPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    className="min-h-[calc(100vh-48px)] p-2 sm:p-4 space-y-2 sm:space-y-3 text-[13px] text-slate-800 font-sans"
    style={{ background: 'linear-gradient(135deg,#eaf3ff 0%,#f6f3ff 50%,#ecfdf5 100%)' }}
  >
    {children}
  </div>
);

/** Khung bo tròn, tiêu đề dải màu, có nút Ẩn / Hiện (ẩn bằng CSS, không huỷ nội dung). */
export const SoftPanel: React.FC<{
  title: React.ReactNode;
  icon?: React.ElementType;
  actions?: React.ReactNode;
  children: React.ReactNode;
  noPad?: boolean;
  className?: string;
  footer?: React.ReactNode;
  defaultOpen?: boolean;
}> = ({ title, icon: Icon, actions, children, noPad, className = '', footer, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`bg-white rounded-[12px] border border-sky-100 shadow-sm overflow-hidden min-w-0 ${className}`}>
      <header
        className={`flex flex-wrap items-center justify-between gap-2 px-4 min-h-11 py-1.5 ${open ? 'border-b border-sky-100' : ''}`}
        style={{ background: 'linear-gradient(90deg,#eff6ff 0%,#f5f3ff 100%)' }}
      >
        <h2 className="text-[13.5px] font-extrabold text-[#1e3a5f] flex items-center gap-2 cursor-pointer select-none" onClick={() => setOpen(!open)}>
          <span className="w-1 h-5 rounded-full" style={{ background: 'linear-gradient(180deg,#3b82f6,#8b5cf6)' }} />
          {Icon && (
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white shadow-sm text-[#3b82f6]">
              <Icon size={13} />
            </span>
          )}
          {title}
        </h2>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 max-w-full min-w-0">
          {open && actions}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            title={open ? 'Ẩn khối' : 'Hiện khối'}
            aria-expanded={open}
            data-testid="panel-toggle"
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-sky-200 bg-white text-[11.5px] font-semibold text-slate-600 hover:bg-sky-50 cursor-pointer"
          >
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {open ? 'Ẩn' : 'Hiện'}
          </button>
        </div>
      </header>
      <div className={open ? '' : 'hidden'}>
        <div className={`max-md:overflow-x-auto ${noPad ? '' : 'p-4'}`}>{children}</div>
        {footer && <div className="px-4 py-2 border-t border-sky-100 bg-sky-50/50 text-[11.5px] text-slate-500">{footer}</div>}
      </div>
    </section>
  );
};

const BTN_CLS: Record<'primary' | 'default' | 'success' | 'danger', string> = {
  primary: `text-white border-transparent shadow-sm hover:brightness-110 ${SOFT_GRADIENT}`,
  success: 'text-white border-transparent shadow-sm hover:brightness-110 bg-gradient-to-r from-[#10b981] to-[#059669]',
  default: 'bg-white border-sky-200 text-slate-700 hover:bg-sky-50',
  danger: 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50',
};
/** Nút bo tròn; nút chính tô gradient xanh – tím. */
export const SoftBtn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN_CLS; icon?: React.ElementType }> = ({
  variant = 'default',
  icon: Icon,
  children,
  className = '',
  ...rest
}) => (
  <button
    type="button"
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full border text-[12.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${BTN_CLS[variant]} ${className}`}
  >
    {Icon && <Icon size={14} />}
    {children}
  </button>
);

/** Nhóm nút chọn 1 dạng viên thuốc. */
export function SoftSegmented<K extends string>({ options, value, onChange }: { options: { key: K; label: React.ReactNode }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto no-scrollbar-x p-0.5 gap-0.5 rounded-full border border-sky-200 bg-white shadow-sm">
      {options.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`shrink-0 h-8 px-4 rounded-full text-[12.5px] cursor-pointer whitespace-nowrap ${value === key ? `text-white font-semibold shadow-sm ${SOFT_GRADIENT}` : 'text-slate-600 hover:bg-sky-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Tab dạng viên thuốc, tab đang chọn tô gradient. */
export function SoftTabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: React.ReactNode; icon?: React.ElementType }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar-x py-1">
      {tabs.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 h-9 px-5 rounded-full border text-[13px] cursor-pointer ${
            value === key ? `text-white font-bold border-transparent shadow-md ${SOFT_GRADIENT}` : 'bg-white/80 border-sky-200 text-slate-600 hover:bg-white'
          }`}
        >
          {Icon && <Icon size={14} />}
          {label}
        </button>
      ))}
    </div>
  );
}

/** Bảng màu thẻ KPI (viền trên · chữ số · nền). */
export const KPI_TONE = {
  blue: { border: '#3b82f6', text: '#1d4ed8', bg: 'linear-gradient(180deg,#eff6ff,#fff 60%)' },
  green: { border: '#10b981', text: '#047857', bg: 'linear-gradient(180deg,#ecfdf5,#fff 60%)' },
  violet: { border: '#8b5cf6', text: '#6d28d9', bg: 'linear-gradient(180deg,#f5f3ff,#fff 60%)' },
  rose: { border: '#f43f5e', text: '#be123c', bg: 'linear-gradient(180deg,#fff1f2,#fff 60%)' },
  amber: { border: '#f59e0b', text: '#b45309', bg: 'linear-gradient(180deg,#fffbeb,#fff 60%)' },
} as const;
export type KpiTone = keyof typeof KPI_TONE;

/** Thẻ KPI số to, viền trên màu, nền gradient nhạt. */
export const SoftKpi: React.FC<{
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  tone?: KpiTone;
  badge?: string;
  onClick?: () => void;
  active?: boolean;
}> = ({ label, value, unit, sub, tone = 'blue', badge, onClick, active }) => {
  const c = KPI_TONE[tone];
  return (
    <div
      onClick={onClick}
      className={`rounded-[10px] shadow-sm px-4 py-3 border border-slate-100 min-w-0 ${onClick ? 'cursor-pointer select-none hover:shadow-md transition-shadow' : ''} ${active ? 'ring-2 ring-offset-1' : ''}`}
      style={{ borderTop: `3px solid ${c.border}`, background: c.bg, ...(active ? ({ '--tw-ring-color': c.border } as React.CSSProperties) : {}) }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-semibold text-slate-600 truncate" title={label}>
          {label}
        </p>
        {badge && (
          <span className="shrink-0 px-2 py-px rounded-full text-[10.5px] font-bold text-white" style={{ background: c.border }}>
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="text-[28px] max-md:text-[22px] leading-9 font-extrabold tabular-nums" style={{ color: c.text }}>
          {value}
        </span>
        {unit && <span className="text-[12px] text-slate-500">{unit}</span>}
      </p>
      {sub && <p className="mt-0.5 text-[11.5px] text-slate-500 truncate">{sub}</p>}
    </div>
  );
};
