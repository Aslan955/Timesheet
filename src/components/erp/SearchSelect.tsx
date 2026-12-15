/**
 * SearchSelect — ô chọn có ô tìm kiếm (dùng cho bộ lọc có nhiều giá trị: Khối, Mã KH, Mã dự án…).
 *  - Bấm ô ⇒ mở danh sách kèm ô tìm; gõ để lọc theo mã / tên (không phân biệt hoa thường, dấu tiếng Việt).
 *  - Bàn phím: ↑ ↓ chọn dòng, Enter chọn, Esc đóng. Dòng đầu là lựa chọn "tất cả" (value = '').
 *  - Danh sách vẽ qua portal (position: fixed) nên không bị khung cha có overflow che.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchOption {
  value: string;
  label: string;
  /** Chữ phụ (VD tên khách hàng, tên dự án) — cũng được tìm. */
  sub?: string;
}
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export const SearchSelect: React.FC<{
  value: string;
  onChange: (v: string) => void;
  options: SearchOption[];
  /** Nhãn của lựa chọn "tất cả" (value = ''). */
  allLabel: string;
  placeholder?: string;
  className?: string;
  /** Độ rộng tối thiểu của danh sách thả xuống (px). */
  menuWidth?: number;
  testId?: string;
}> = ({ value, onChange, options, allLabel, placeholder = 'Tìm…', className = '', menuWidth = 260, testId }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cur = options.find((o) => o.value === value);
  const list = useMemo(() => {
    const all: SearchOption[] = [{ value: '', label: allLabel }, ...options];
    const k = norm(q.trim());
    return k ? all.filter((o) => o.value && norm(`${o.label} ${o.sub || ''}`).includes(k)) : all;
  }, [options, q, allLabel]);

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    // Không rộng quá màn hình (mobile)
    const width = Math.min(Math.max(r.width, menuWidth), window.innerWidth - 16);
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 2, width });
  };
  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    setQ('');
    setHi(Math.max(0, [{ value: '' }, ...options].findIndex((o) => o.value === value)));
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !menu.current?.contains(t)) setOpen(false);
    };
    const move = () => place();
    document.addEventListener('mousedown', down);
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('resize', move);
      window.removeEventListener('scroll', move, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    menu.current?.querySelector('[data-hi="1"]')?.scrollIntoView({ block: 'nearest' });
  }, [hi, open]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    btn.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setHi((i) => Math.min(list.length - 1, i + 1)));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setHi((i) => Math.max(0, i - 1)));
    else if (e.key === 'Enter') (e.preventDefault(), list[hi] && pick(list[hi].value));
    else if (e.key === 'Escape') (e.preventDefault(), setOpen(false), btn.current?.focus());
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => (open ? setOpen(false) : (place(), setOpen(true)))}
        onKeyDown={(e) => (e.key === 'ArrowDown' || e.key === 'Enter') && !open && (e.preventDefault(), place(), setOpen(true))}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={cur ? `${cur.label}${cur.sub ? ` — ${cur.sub}` : ''}` : allLabel}
        className={`inline-flex h-7 max-md:h-9 items-center gap-1 rounded-[3px] border bg-white pl-2 pr-1 text-left text-[12.5px] outline-none focus:border-[#1f5fa8] ${
          value ? 'border-[#1f5fa8] bg-[#eef4fb] font-semibold text-[#1e3a5f]' : 'border-slate-300 text-slate-700'
        } ${className}`}
        data-testid={testId}
      >
        <span className="min-w-0 flex-1 truncate">{cur ? `${cur.label}${cur.sub ? ` — ${cur.sub}` : ''}` : allLabel}</span>
        {value ? (
          <span
            role="button"
            title="Bỏ chọn"
            onClick={(e) => (e.stopPropagation(), onChange(''))}
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-rose-600"
            data-testid={testId && `${testId}-clear`}
          >
            <X size={12} />
          </span>
        ) : null}
        <ChevronDown size={13} className="shrink-0 text-slate-400" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div ref={menu} style={{ position: 'fixed', left: pos.left, top: pos.top, width: pos.width }} className="z-[140] rounded-[4px] border border-slate-300 bg-white text-[12.5px] shadow-lg" data-testid={testId && `${testId}-menu`}>
            <div className="relative border-b border-slate-200 p-1.5">
              <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={input}
                autoFocus
                value={q}
                onChange={(e) => (setQ(e.target.value), setHi(0))}
                onKeyDown={onKey}
                placeholder={placeholder}
                className="h-7 w-full rounded-[3px] border border-slate-300 pl-7 pr-2 outline-none focus:border-[#1f5fa8]"
                data-testid={testId && `${testId}-search`}
              />
            </div>
            <div role="listbox" className="max-h-64 overflow-auto py-1">
              {list.map((o, i) => (
                <div
                  key={o.value || '__all'}
                  role="option"
                  aria-selected={o.value === value}
                  data-hi={i === hi ? '1' : undefined}
                  onMouseEnter={() => setHi(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o.value)}
                  className={`flex cursor-pointer items-center gap-2 px-2.5 py-1 ${i === hi ? 'bg-[#eaf2fc]' : ''} ${o.value === value ? 'font-semibold text-[#1e3a5f]' : ''}`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {o.value ? <span className="font-mono">{o.label}</span> : o.label}
                    {o.sub && <span className="font-sans font-normal text-slate-500"> — {o.sub}</span>}
                  </span>
                  {o.value === value && <Check size={13} className="shrink-0 text-[#1f5fa8]" />}
                </div>
              ))}
              {!list.length && <p className="px-3 py-3 text-center text-slate-400">Không tìm thấy "{q}".</p>}
            </div>
            <div className="border-t border-slate-100 px-2.5 py-1 text-[11px] text-slate-400">
              {q.trim() ? `${list.length} kết quả` : `${options.length} lựa chọn`} · ↑ ↓ Enter để chọn
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
