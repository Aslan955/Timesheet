/**
 * SoftKit — bộ giao diện "mềm" (khung bo tròn, nền sáng, tiêu đề dải màu, nút / tab viên thuốc gradient xanh – tím)
 * lấy theo màn Mục tiêu kinh doanh (BizTargetPage). Dùng cho màn CP tài chính; API giữ như Erp.tsx để thay import là xong.
 */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { erp as baseErp, Tone } from './Erp';

export { ErpTitleBar, FormRow, Tag } from './Erp';

export const SOFT_BG = 'linear-gradient(135deg,#eaf3ff 0%,#f6f3ff 50%,#ecfdf5 100%)';
const SOFT_INPUT = 'h-9 border border-sky-200 rounded-[10px] px-3 text-[13px] text-slate-800 bg-white outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 disabled:bg-slate-100 disabled:text-slate-500';
export const erp = {
  ...baseErp,
  input: SOFT_INPUT,
  inputFull: `${SOFT_INPUT} w-full`,
  th: 'bg-gradient-to-b from-sky-50 to-sky-100 border border-sky-200 px-2.5 py-2 font-bold text-[#1e3a5f] text-[12px] whitespace-nowrap',
  td: 'border border-slate-100 px-2.5 py-1.5',
  tr: 'even:bg-sky-50/40 hover:bg-sky-100/60',
  totalRow: 'bg-amber-50 font-bold text-slate-800 [&>td]:border-amber-100',
};

/** Thanh lọc / thao tác đầu tab: một thẻ, một hàng (hẹp thì xuống dòng) — như màn Mục tiêu kinh doanh. */
export const TOOLBAR = 'flex flex-wrap items-center gap-x-3 gap-y-2 bg-white/90 rounded-[12px] border border-sky-100 shadow-sm px-3 py-2';

/** Thẻ trắng không tiêu đề. */
export const InfoCard: React.FC<{ children: React.ReactNode; className?: string; testid?: string }> = ({ children, className = '', testid }) => (
  <section className={`bg-white rounded-[12px] border border-sky-100 shadow-sm px-4 py-2.5 min-w-0 ${className}`} data-testid={testid}>
    {children}
  </section>
);

/** Một hàng "Nhãn: giá trị" (thẻ phạm vi). */
export const InfoLine: React.FC<{ items: [string, React.ReactNode][]; right?: React.ReactNode }> = ({ items, right }) => (
  <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[12.5px]">
    {items.map(([k, v]) => (
      <span key={k} className="whitespace-nowrap">
        <span className="text-slate-500">{k}: </span>
        <b className="text-slate-800">{v}</b>
      </span>
    ))}
    {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
  </div>
);

/** Khung nền nhạt gói ô chỉ số + biểu đồ. */
export const SummaryFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="space-y-3 rounded-[14px] p-3 border border-sky-100" style={{ background: SOFT_BG }}>
    {children}
  </div>
);

export const SoftPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-[calc(100vh-48px)] p-2 sm:p-4 space-y-2 sm:space-y-3 text-[13px] text-slate-800 font-sans" style={{ background: SOFT_BG }}>
    {children}
  </div>
);

export const Panel: React.FC<{
  title: React.ReactNode;
  icon?: React.ElementType;
  actions?: React.ReactNode;
  children: React.ReactNode;
  noPad?: boolean;
  className?: string;
  footer?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}> = ({ title, icon: Icon, actions, children, noPad, className = '', footer, defaultOpen = true }) => {
  // Ẩn / hiện nội dung chỉ bằng CSS (không huỷ) để dữ liệu đang nhập trong khung không mất.
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`bg-white rounded-[12px] border border-sky-100 shadow-sm overflow-hidden min-w-0 ${className}`}>
      <header className={`flex flex-wrap items-center justify-between gap-2 px-4 min-h-11 py-1.5 ${open ? 'border-b border-sky-100' : ''}`} style={{ background: 'linear-gradient(90deg,#eff6ff 0%,#f5f3ff 100%)' }}>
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
  primary: 'text-white border-transparent shadow-sm hover:brightness-110 bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]',
  success: 'text-white border-transparent shadow-sm hover:brightness-110 bg-gradient-to-r from-[#10b981] to-[#059669]',
  default: 'bg-white border-sky-200 text-slate-700 hover:bg-sky-50',
  danger: 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50',
};
export const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN_CLS; icon?: React.ElementType }> = ({ variant = 'default', icon: Icon, children, className = '', ...rest }) => (
  <button
    type="button"
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full border text-[12.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${BTN_CLS[variant]} ${className}`}
  >
    {Icon && <Icon size={14} />}
    {children}
  </button>
);

export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: React.ReactNode }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto no-scrollbar-x p-0.5 gap-0.5 rounded-full border border-sky-200 bg-white shadow-sm">
      {options.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`shrink-0 h-8 px-4 rounded-full text-[12.5px] cursor-pointer whitespace-nowrap ${value === key ? 'text-white font-semibold shadow-sm bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]' : 'text-slate-600 hover:bg-sky-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function FolderTabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: React.ReactNode; icon?: React.ElementType }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar-x py-1">
      {tabs.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 h-9 px-5 rounded-full border text-[13px] cursor-pointer ${
            value === key ? 'text-white font-bold border-transparent shadow-md bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]' : 'bg-white/80 border-sky-200 text-slate-600 hover:bg-white'
          }`}
        >
          {Icon && <Icon size={14} />}
          {label}
        </button>
      ))}
    </div>
  );
}

const KPI_TONE: Record<Tone, { border: string; text: string; bg: string }> = {
  neutral: { border: '#3b82f6', text: '#1d4ed8', bg: 'linear-gradient(180deg,#eff6ff,#fff 60%)' },
  good: { border: '#10b981', text: '#047857', bg: 'linear-gradient(180deg,#ecfdf5,#fff 60%)' },
  bad: { border: '#f43f5e', text: '#be123c', bg: 'linear-gradient(180deg,#fff1f2,#fff 60%)' },
};
/** Ô KPI: viền trên màu, số lớn đậm — như khối Tổng hợp của Mục tiêu kinh doanh. */
export const KpiBox: React.FC<{
  label: string;
  value: React.ReactNode;
  valueText?: string;
  sub?: React.ReactNode;
  badge?: string;
  tone?: Tone;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}> = ({ label, value, valueText = '', sub, badge, tone = 'neutral', onClick, active, className = '' }) => {
  const k = KPI_TONE[tone];
  // Cỡ số co theo bề rộng ô (container query) để số dài không tràn khi lưới 5 ô hẹp
  const max = valueText.length > 14 ? 22 : 26;
  return (
    <div
      onClick={onClick}
      className={`flex flex-col rounded-[10px] shadow-sm px-4 py-3 border border-slate-100 min-w-0 ${onClick ? 'cursor-pointer hover:shadow-md transition-all select-none' : ''} ${active ? 'ring-2 ring-emerald-500' : ''} ${className}`}
      style={{ borderTop: `3px solid ${k.border}`, background: k.bg, containerType: 'inline-size' }}
    >
      {/* Nhãn được xuống dòng, chiếm phần trống ⇒ số và dòng phụ luôn thẳng hàng giữa các ô */}
      <p className="flex-1 text-[12.5px] font-semibold text-slate-600 flex items-start justify-between gap-2">
        <span>{label}</span>
        {badge && <span className="shrink-0 px-1.5 rounded-full border border-slate-200 bg-white text-[11px] font-bold tabular-nums text-slate-600">{badge}</span>}
      </p>
      <p className="mt-1 font-extrabold tabular-nums whitespace-nowrap overflow-hidden text-ellipsis" style={{ color: k.text, fontSize: `clamp(15px, 10.5cqi, ${max}px)`, lineHeight: 1.35 }} title={valueText || undefined}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[11.5px] text-slate-500 truncate" title={typeof sub === 'string' ? sub : undefined}>{sub}</p>}
    </div>
  );
};
