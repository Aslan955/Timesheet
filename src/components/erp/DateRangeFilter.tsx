/**
 * Lọc khoảng thời gian cho cột ngày (dùng chung) — anh Nam 16/12/2026.
 *  - Chọn nhanh: Tuần này, Tháng này, 3 tháng tới, 6 tháng tới, Năm nay, Năm sau (bấm là áp dụng ngay).
 *  - Theo tháng / Theo năm / Từ ngày – Đến ngày (có thể bỏ trống 1 đầu).
 *  - Tuần tính từ Thứ 2 đến Chủ nhật; "3 / 6 tháng tới" tính từ hôm nay.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarRange } from 'lucide-react';

export type DateRange = { from: string; to: string; label: string; preset?: PresetKey };
export type PresetKey = 'week' | 'month' | 'next3' | 'next6' | 'year' | 'nextYear';
export const DATE_PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'next3', label: '3 tháng tới' },
  { key: 'next6', label: '6 tháng tới' },
  { key: 'year', label: 'Năm nay' },
  { key: 'nextYear', label: 'Năm sau' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayLocal = () => iso(new Date());
const dmy = (s: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate(); // m: 1–12
const plusMonths = (s: string, n: number) => {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  return iso(new Date(t.getFullYear(), t.getMonth(), Math.min(d, lastDay(t.getFullYear(), t.getMonth() + 1))));
};

/** Khoảng ngày của 1 lựa chọn nhanh (theo ngày hôm nay). */
export const presetRange = (k: PresetKey, today = todayLocal()): DateRange => {
  const [y, m] = today.split('-').map(Number);
  const label = DATE_PRESETS.find((p) => p.key === k)!.label;
  if (k === 'week') {
    const d = new Date(`${today}T00:00:00`);
    const dow = (d.getDay() + 6) % 7; // Thứ 2 = 0
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return { from: iso(mon), to: iso(sun), label, preset: k };
  }
  if (k === 'month') return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, label, preset: k };
  if (k === 'next3') return { from: today, to: plusMonths(today, 3), label, preset: k };
  if (k === 'next6') return { from: today, to: plusMonths(today, 6), label, preset: k };
  if (k === 'year') return { from: `${y}-01-01`, to: `${y}-12-31`, label, preset: k };
  return { from: `${y + 1}-01-01`, to: `${y + 1}-12-31`, label, preset: k };
};
export const inDateRange = (value: string | undefined | null, r: Pick<DateRange, 'from' | 'to'>) => !!value && (!r.from || value >= r.from) && (!r.to || value <= r.to);
export const rangeText = (r: DateRange) => `${r.label}${r.preset ? ` (${dmy(r.from)} – ${dmy(r.to)})` : ''}`;
const customLabel = (from: string, to: string) => (from && to ? `${dmy(from)} – ${dmy(to)}` : from ? `Từ ${dmy(from)}` : `Đến ${dmy(to)}`);

export const DateRangeButton: React.FC<{ label?: string; value: DateRange | null; onApply: (r: DateRange | null) => void; testid?: string }> = ({ label, value, onApply, testid = 'daterange-btn' }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [lbl, setLbl] = useState('');
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const W = 300;
  const y0 = Number(todayLocal().slice(0, 4));
  const place = () => {
    const r = btn.current!.getBoundingClientRect();
    const h = box.current?.offsetHeight || 420;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    const top = r.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    setPos({ left, top });
  };
  const show = () => {
    setFrom(value?.from || '');
    setTo(value?.to || '');
    setLbl(value && !value.preset ? value.label : '');
    setOpen(true);
  };
  useLayoutEffect(() => {
    if (open) place();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    const away = (e: Event) => !box.current?.contains(e.target as Node) && place();
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = !!value;
  const bad = !!from && !!to && to < from;
  const month = from && to && from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7) && Number(to.slice(8)) === lastDay(Number(to.slice(0, 4)), Number(to.slice(5, 7))) ? from.slice(0, 7) : '';
  const year = from && to && from.endsWith('-01-01') && to === `${from.slice(0, 4)}-12-31` ? from.slice(0, 4) : '';
  const apply = () => {
    if (bad || (!from && !to)) return;
    onApply({ from, to, label: lbl || customLabel(from, to) });
    setOpen(false);
  };
  const inp = 'w-full h-7 px-2 border border-slate-300 rounded-[3px] outline-none focus:border-[#1f5fa8] text-[12.5px] bg-white';
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={(e) => (e.stopPropagation(), open ? setOpen(false) : show())}
        title={on ? `Đang lọc: ${rangeText(value!)} — bấm để sửa` : `Lọc khoảng thời gian${label ? ` ${label}` : ''}`}
        aria-label={`Lọc khoảng thời gian${label ? ` ${label}` : ''}`}
        data-testid={testid}
        className={`shrink-0 inline-flex items-center justify-center w-[20px] h-[20px] rounded-[3px] cursor-pointer transition-colors ${
          on ? 'bg-[#1f5fa8] text-white hover:bg-[#184d8a]' : open ? 'bg-slate-300 text-slate-700' : 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'
        }`}
      >
        <CalendarRange size={12} />
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            role="dialog"
            aria-label="Lọc khoảng thời gian"
            data-testid="daterange-pop"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'fixed', left: pos.left, top: pos.top, width: W, zIndex: 1000 }}
            className="bg-white border border-slate-300 rounded-[4px] shadow-xl text-[12.5px] font-normal normal-case tracking-normal text-slate-700 text-left"
          >
            <div className="flex items-center px-3 pt-2.5 pb-1.5">
              <span className="font-bold text-[13px] text-slate-800">Khoảng thời gian{label ? ` · ${label}` : ''}</span>
              {on && (
                <button type="button" onClick={() => (onApply(null), setOpen(false))} className="ml-auto text-[12px] text-[#1f5fa8] hover:underline cursor-pointer" data-testid="daterange-clear">
                  Bỏ lọc
                </button>
              )}
            </div>
            <div className="px-3 pb-2">
              <p className="text-[11px] font-semibold text-slate-500 mb-1">Chọn nhanh</p>
              <div className="grid grid-cols-3 gap-1">
                {DATE_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => (onApply(presetRange(p.key)), setOpen(false))}
                    className={`h-7 rounded-[3px] border text-[12px] cursor-pointer ${value?.preset === p.key ? 'border-[#1f5fa8] bg-[#1f5fa8] text-white font-semibold' : 'border-slate-300 bg-white hover:bg-[#eef4fb]'}`}
                    data-testid={`daterange-p-${p.key}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="px-3 py-2 border-t border-slate-200 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-500">Theo tháng</span>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    const [y, m] = v.split('-').map(Number);
                    setFrom(`${v}-01`);
                    setTo(`${v}-${pad(lastDay(y, m))}`);
                    setLbl(`Tháng ${pad(m)}/${y}`);
                  }}
                  className={inp}
                  data-testid="daterange-month"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-500">Theo năm</span>
                <select
                  value={year}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    setFrom(`${v}-01-01`);
                    setTo(`${v}-12-31`);
                    setLbl(`Năm ${v}`);
                  }}
                  className={inp}
                  data-testid="daterange-year"
                >
                  <option value="">— Năm —</option>
                  {Array.from({ length: 9 }, (_, i) => y0 - 4 + i).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="px-3 py-2 border-t border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500 mb-1">Từ ngày – Đến ngày</p>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={from} max={to || undefined} onChange={(e) => (setFrom(e.target.value), setLbl(''))} className={inp} data-testid="daterange-from" />
                <input type="date" value={to} min={from || undefined} onChange={(e) => (setTo(e.target.value), setLbl(''))} className={inp} data-testid="daterange-to" />
              </div>
              {bad && <p className="mt-1 text-[11px] text-rose-600">Đến ngày phải sau Từ ngày</p>}
              <p className="mt-1 text-[11px] text-slate-400">Có thể bỏ trống 1 đầu (vd chỉ chọn Từ ngày).</p>
            </div>
            <div className="flex gap-2 p-2 border-t border-slate-200 bg-[#f7f9fc]">
              <button type="button" onClick={() => setOpen(false)} className="flex-1 h-7 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-50 font-semibold cursor-pointer">
                Huỷ
              </button>
              <button
                type="button"
                disabled={bad || (!from && !to)}
                onClick={apply}
                className="flex-1 h-7 rounded-[3px] border border-[#1f5fa8] bg-[#1f5fa8] text-white font-semibold cursor-pointer hover:bg-[#184d8a] disabled:opacity-45 disabled:cursor-default"
                data-testid="daterange-apply"
              >
                Áp dụng
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
