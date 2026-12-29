/**
 * Lọc khoảng thời gian cho cột ngày (dùng chung) — anh Nam 16/12/2026.
 *  - Chọn nhanh: Tuần này, Tháng này, 3 tháng tới, 6 tháng tới, Năm nay, Năm sau (bấm là áp dụng ngay).
 *  - Theo tháng / Theo năm / Từ ngày – Đến ngày (có thể bỏ trống 1 đầu).
 *  - Tuần tính từ Thứ 2 đến Chủ nhật; "3 / 6 tháng tới" tính từ hôm nay.
 *  - Ô Từ ngày / Đến ngày gõ tay được, năm gõ tắt 2 chữ số (vd 15/12/25 hoặc 25) rồi Enter / rời ô ⇒ năm 2025 — xem parseDateText().
 *  - Báo cáo theo tháng (Báo cáo lãi lỗ, 29/12/2026): `byMonth` ⇒ Từ tháng – Đến tháng, luôn tròn tháng; `presets` = danh sách chọn nhanh riêng;
 *    `trigger` = ô hiện chữ khoảng đang chọn thay cho nút biểu tượng ở tiêu đề cột.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, CalendarRange } from 'lucide-react';

export type DateRange = { from: string; to: string; label: string; preset?: string };
export type PresetKey = 'week' | 'month' | 'next3' | 'next6' | 'year' | 'nextYear';
export const DATE_PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'next3', label: '3 tháng tới' },
  { key: 'next6', label: '6 tháng tới' },
  { key: 'year', label: 'Năm nay' },
  { key: 'nextYear', label: 'Năm sau' },
];

/** 1 lựa chọn nhanh riêng của màn. */
export type RangePreset = { key: string; label: string; range: () => DateRange };
/** Chọn nhanh cho báo cáo theo tháng (nhìn về trước): Tháng này, Tháng trước, 3 / 6 tháng qua (gồm tháng này), Năm nay, Năm trước. */
export const MONTH_PRESETS: RangePreset[] = (
  [
    ['m0', 'Tháng này', 0, 0],
    ['m1', 'Tháng trước', -1, -1],
    ['m3', '3 tháng qua', -2, 0],
    ['m6', '6 tháng qua', -5, 0],
    ['y0', 'Năm nay', null, 0],
    ['y1', 'Năm trước', null, -1],
  ] as [string, string, number | null, number][]
).map(([key, label, a, b]) => ({
  key,
  label,
  range: () => {
    const t = new Date();
    if (a === null) return { from: `${t.getFullYear() + b}-01-01`, to: `${t.getFullYear() + b}-12-31`, label, preset: key };
    return { from: iso(new Date(t.getFullYear(), t.getMonth() + a, 1)), to: iso(new Date(t.getFullYear(), t.getMonth() + b + 1, 0)), label, preset: key };
  },
}));

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayLocal = () => iso(new Date());
const dmy = (s: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const mmyyyy = (s: string) => (s ? `${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
/** Làm tròn về ngày đầu / ngày cuối của tháng. */
const snapMonth = (s: string, end?: boolean) => (s ? `${s.slice(0, 7)}-${end ? pad(lastDay(Number(s.slice(0, 4)), Number(s.slice(5, 7)))) : '01'}` : '');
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
/** Năm gõ tắt 2 chữ số (ô ngày trả về 0025-…) ⇒ 2025; năm đủ 4 chữ số giữ nguyên. */
export const fixYear = (v: string) => {
  const m = v.match(/^(\d{4})-(.+)$/);
  if (!m) return v;
  const y = Number(m[1]);
  return y < 100 ? `${2000 + y}-${m[2]}` : v;
};
export const inDateRange = (value: string | undefined | null, r: Pick<DateRange, 'from' | 'to'>) => !!value && (!r.from || value >= r.from) && (!r.to || value <= r.to);
export const rangeText = (r: DateRange) => `${r.label}${r.preset ? ` (${dmy(r.from)} – ${dmy(r.to)})` : ''}`;
/** Chữ của khoảng theo tháng: "Tháng 08/2026", "3 tháng qua (10/2026 – 12/2026)". */
export const monthRangeText = (r: DateRange) => `${r.label}${r.preset ? ` (${r.from.slice(0, 7) === r.to.slice(0, 7) ? mmyyyy(r.from) : `${mmyyyy(r.from)} – ${mmyyyy(r.to)}`})` : ''}`;
const monthLabel = (from: string, to: string) =>
  from && to ? (from.slice(0, 7) === to.slice(0, 7) ? `Tháng ${mmyyyy(from)}` : `${mmyyyy(from)} – ${mmyyyy(to)}`) : from ? `Từ ${mmyyyy(from)}` : `Đến ${mmyyyy(to)}`;
const customLabel = (from: string, to: string) => (from && to ? `${dmy(from)} – ${dmy(to)}` : from ? `Từ ${dmy(from)}` : `Đến ${dmy(to)}`);

/**
 * Đọc ngày gõ tay (anh Nam 16/12/2026): năm gõ tắt 2 chữ số ⇒ 20xx.
 *  - "15/12/25", "15-12-2025", "151225", "15122025" ⇒ 15/12/2025
 *  - "15/12" ⇒ năm nay · "12/25", "12/2025" ⇒ cả tháng 12/2025 · "25", "2025" ⇒ cả năm 2025
 *  - end = true (ô Đến ngày): tháng / năm lấy ngày cuối; ngược lại lấy ngày đầu.
 */
export const parseDateText = (raw: string, end = false, today = todayLocal()): string | null => {
  const t = raw.trim();
  if (!t) return '';
  const yr = (s: string) => (s.length <= 2 ? 2000 + Number(s) : Number(s));
  const ok = (y: number, m: number, d: number) => y >= 1900 && y <= 2199 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
  const out = (y: number, m: number, d: number) => (ok(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null);
  if (/^\d+$/.test(t)) {
    if (t.length === 2 || t.length === 4) {
      const y = yr(t);
      return end ? out(y, 12, 31) : out(y, 1, 1);
    }
    if (t.length === 6) return out(yr(t.slice(4)), Number(t.slice(2, 4)), Number(t.slice(0, 2)));
    if (t.length === 8) return out(yr(t.slice(4)), Number(t.slice(2, 4)), Number(t.slice(0, 2)));
    return null;
  }
  const p = t.split(/[/.\-\s]+/).filter(Boolean);
  if (p.some((x) => !/^\d+$/.test(x))) return null;
  if (p.length === 3) return out(yr(p[2]), Number(p[1]), Number(p[0]));
  if (p.length === 2) {
    const [a, b] = p;
    if (b.length === 4 || Number(b) > 12) {
      const y = yr(b);
      const m = Number(a);
      return m >= 1 && m <= 12 ? (end ? out(y, m, lastDay(y, m)) : out(y, m, 1)) : null;
    }
    return out(Number(today.slice(0, 4)), Number(b), Number(a));
  }
  return null;
};

/** Gõ cả năm ("25") hoặc cả tháng ("12/25") ⇒ [ngày đầu, ngày cuối]; gõ 1 ngày cụ thể ⇒ null. */
export const spanOf = (raw: string): [string, string] | null => {
  const t = raw.trim();
  const isYear = /^\d{2}$|^\d{4}$/.test(t);
  const p = t.split(/[/.\-\s]+/).filter(Boolean);
  const isMonth = p.length === 2 && p.every((x) => /^\d+$/.test(x)) && (p[1].length === 4 || Number(p[1]) > 12);
  if (!isYear && !isMonth) return null;
  const a = parseDateText(t, false);
  const b = parseDateText(t, true);
  return a && b ? [a, b] : null;
};

/** Ô ngày gõ tay dd/mm/yyyy (năm gõ tắt được) + nút lịch để chọn. Enter ⇒ onEnter với ngày đã đọc. */
export const DateText: React.FC<{
  value: string;
  onChange: (iso: string) => void;
  end?: boolean;
  onEnter?: (iso: string) => void;
  /** Gõ cả năm / cả tháng ⇒ báo khoảng [đầu, cuối] (ô Từ ngày dùng để điền luôn Đến ngày khi đang trống). */
  onSpan?: (from: string, to: string) => void;
  testid?: string;
  className?: string;
  /** Chỉ chọn tới tháng: hiện MM/YYYY, giá trị luôn là ngày đầu / cuối tháng. */
  byMonth?: boolean;
}> = ({ value, onChange, end, onEnter, onSpan, testid, className = '', byMonth }) => {
  const show = byMonth ? mmyyyy : dmy;
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setText(show(value));
    setBad(false);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const raw = parseDateText(text, end);
    const v = raw && byMonth ? snapMonth(raw, end) : raw;
    if (v === null) {
      setBad(true);
      return null;
    }
    setBad(false);
    setText(show(v));
    if (v !== value) onChange(v);
    const sp = onSpan ? spanOf(text) : null;
    if (sp) onSpan!(sp[0], sp[1]);
    return v;
  };
  return (
    <span className="relative block">
      <input
        value={text}
        onChange={(e) => (setText(e.target.value), setBad(false))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const v = commit();
          if (v !== null) onEnter?.(v);
        }}
        placeholder={byMonth ? 'mm/yyyy' : 'dd/mm/yyyy'}
        title={byMonth ? 'Gõ tháng mm/yy (vd 8/26) hoặc năm (26)' : 'Gõ ngày dd/mm/yy (vd 15/12/25), tháng mm/yy (12/25) hoặc năm (25)'}
        className={`${className} pr-7 ${bad ? '!border-rose-400 bg-rose-50/40' : ''}`}
        data-testid={testid}
      />
      <button
        type="button"
        tabIndex={-1}
        title="Chọn trên lịch"
        onClick={() => {
          const el = pick.current;
          if (!el) return;
          try {
            el.showPicker();
          } catch {
            el.focus();
          }
        }}
        className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-[#1f5fa8] cursor-pointer"
      >
        <CalendarDays size={13} />
      </button>
      <input ref={pick} type={byMonth ? 'month' : 'date'} tabIndex={-1} aria-hidden value={byMonth ? value.slice(0, 7) : value} onChange={(e) => onChange(byMonth ? snapMonth(e.target.value, end) : e.target.value)} className="absolute right-0 bottom-0 w-0 h-0 opacity-0 pointer-events-none" />
    </span>
  );
};

export const DateRangeButton: React.FC<{
  label?: string;
  value: DateRange | null;
  onApply: (r: DateRange | null) => void;
  testid?: string;
  presets?: RangePreset[];
  byMonth?: boolean;
  /** Có ⇒ nút là 1 ô hiện chữ khoảng đang chọn (thanh lọc); `empty` = chữ khi không lọc. */
  trigger?: { className: string; empty: string };
  /** Chữ nút xoá lựa chọn (mặc định "Bỏ lọc"). */
  clearText?: string;
}> = ({ label, value, onApply, testid = 'daterange-btn', presets = DATE_PRESETS.map((p) => ({ ...p, range: () => presetRange(p.key) })), byMonth, trigger, clearText = 'Bỏ lọc' }) => {
  const textOf = byMonth ? monthRangeText : rangeText;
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
    spanTo.current = '';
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
  const bad = !!from && !!to && fixYear(to) < fixYear(from);
  const month = from && to && from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7) && Number(to.slice(8)) === lastDay(Number(to.slice(0, 4)), Number(to.slice(5, 7))) ? from.slice(0, 7) : '';
  const year = from && to && from.endsWith('-01-01') && to === `${from.slice(0, 4)}-12-31` ? from.slice(0, 4) : '';
  const apply = (f = from, t = to) => {
    if ((f && t && t < f) || (!f && !t)) return;
    onApply({ from: f, to: t, label: lbl || (byMonth ? monthLabel(f, t) : customLabel(f, t)) });
    setOpen(false);
  };
  /** Rời ô / Enter: sửa năm gõ tắt (25 ⇒ 2025); Enter thì áp dụng luôn. */
  // Ô Từ ngày gõ cả năm / tháng khi Đến ngày trống ⇒ điền luôn Đến ngày (dùng ngay cho Enter, trước khi state kịp cập nhật)
  const spanTo = useRef('');
  const fixNow = () => {
    const f = fixYear(from);
    const t = fixYear(to);
    if (f !== from) setFrom(f);
    if (t !== to) setTo(t);
    if (lbl && (f !== from || t !== to)) setLbl(lbl.replace(/\/(\d{1,2})$/, (_, y) => `/${2000 + Number(y)}`).replace(/^Năm (\d{1,2})$/, (_, y) => `Năm ${2000 + Number(y)}`));
    return [f, t] as const;
  };
  const dateKeys = {
    onBlur: () => fixNow(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const [f, t] = fixNow();
      apply(f, t);
    },
  };
  const inp = 'w-full h-7 px-2 border border-slate-300 rounded-[3px] outline-none focus:border-[#1f5fa8] text-[12.5px] bg-white';
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={(e) => (e.stopPropagation(), open ? setOpen(false) : show())}
        title={on ? `Đang lọc: ${textOf(value!)} — bấm để sửa` : `Lọc khoảng thời gian${label ? ` ${label}` : ''}`}
        aria-label={`Lọc khoảng thời gian${label ? ` ${label}` : ''}`}
        data-testid={testid}
        className={
          trigger
            ? `inline-flex items-center gap-2 text-left cursor-pointer ${trigger.className}`
            : `shrink-0 inline-flex items-center justify-center w-[20px] h-[20px] rounded-[3px] cursor-pointer transition-colors ${
                on ? 'bg-[#1f5fa8] text-white hover:bg-[#184d8a]' : open ? 'bg-slate-300 text-slate-700' : 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'
              }`
        }
      >
        {trigger && <span className="flex-1 min-w-0 truncate">{on ? textOf(value!) : trigger.empty}</span>}
        <CalendarRange size={trigger ? 14 : 12} className={trigger ? 'shrink-0 text-slate-400' : undefined} />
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
                  {clearText}
                </button>
              )}
            </div>
            <div className="px-3 pb-2">
              <p className="text-[11px] font-semibold text-slate-500 mb-1">Chọn nhanh</p>
              <div className="grid grid-cols-3 gap-1">
                {presets.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => (onApply(p.range()), setOpen(false))}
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
                  {...dateKeys}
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
              <p className="text-[11px] font-semibold text-slate-500 mb-1">{byMonth ? 'Từ tháng – Đến tháng' : 'Từ ngày – Đến ngày'}</p>
              <div className="grid grid-cols-2 gap-2">
                <DateText
                  byMonth={byMonth}
                  value={from}
                  onChange={(v) => (setFrom(v), setLbl(''))}
                  onSpan={(a, b) => !to && (spanTo.current = b, setTo(b))}
                  onEnter={(v) => apply(v, spanTo.current || fixYear(to))}
                  className={inp}
                  testid="daterange-from"
                />
                <DateText byMonth={byMonth} value={to} end onChange={(v) => ((spanTo.current = ''), setTo(v), setLbl(''))} onEnter={(v) => apply(fixYear(from), v)} className={inp} testid="daterange-to" />
              </div>
              {bad && <p className="mt-1 text-[11px] text-rose-600">{byMonth ? 'Đến tháng phải sau Từ tháng' : 'Đến ngày phải sau Từ ngày'}</p>}
              <p className="mt-1 text-[11px] text-slate-400">{byMonth ? 'Gõ tay được: 8/26 ⇒ 08/2026; 26 ⇒ cả năm 2026. Có thể bỏ trống 1 đầu.' : 'Gõ tay được: 15/12/25 ⇒ 15/12/2025; 12/25 ⇒ cả tháng; 25 ⇒ cả năm 2025. Có thể bỏ trống 1 đầu.'}</p>
            </div>
            <div className="flex gap-2 p-2 border-t border-slate-200 bg-[#f7f9fc]">
              <button type="button" onClick={() => setOpen(false)} className="flex-1 h-7 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-50 font-semibold cursor-pointer">
                Huỷ
              </button>
              <button
                type="button"
                disabled={bad}
                onClick={() => {
                  const [f, t] = fixNow();
                  apply(f, t);
                }}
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
