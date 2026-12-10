/**
 * Công nợ phải thu › tab Biểu đồ — 10 biểu đồ, MỖI biểu đồ có bộ lọc riêng: Khối (mặc định Toàn công ty) → Dự án → Ngày chốt.
 *  - Ngày chốt: mặc định hôm nay (số liệu hiện tại); chọn ngày quá khứ ⇒ số liệu chốt lúc 23:00 ngày đó, mọi mốc "hôm nay" tính theo ngày chốt.
 *  - Dữ liệu đầu vào là các công nợ người xem được thấy (theo Phân quyền / "Xem với tư cách").
 * Biểu đồ vẽ bằng HTML/CSS/SVG (không thêm thư viện); mỗi biểu đồ có chế độ xem dạng bảng.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClockOff,
  BarChart3,
  FileClock,
  Filter,
  History,
  Users,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  Hourglass,
  Layers,
  MousePointerClick,
  PieChart,
} from 'lucide-react';
import { Panel, Segmented, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { Receivable, creditOf, daysBetween, dueChangesOf, isForecastOverdue, remainingOf, todayIso, totalOf, useReceivables } from '../business/ReceivableContext';

// Màu theo vai trò (bảng màu phân loại đã kiểm tra độ phân biệt cho người mù màu): xanh = chưa quá hạn / đến hạn, cam = quá hạn, xanh ngọc = đã thu
const C = { top: '#1f4e79', ok: '#257de0', over: '#f47230', paid: '#00b894', week: '#1f4e79', today: '#0f766e', overDiv: '#9f2a40', missing: '#9ca3af' };

const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
/** Số tiền rút gọn: 1.25 tỷ · 350 tr. */
export const short = (v: number) => {
  const a = Math.abs(v);
  const trim = (s: string) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);
  if (a >= 1e9) return `${trim((v / 1e9).toFixed(a >= 1e11 ? 0 : a >= 1e10 ? 1 : 2))} tỷ`;
  if (a >= 1e6) return `${trim((v / 1e6).toFixed(a >= 1e8 ? 0 : 1))} tr`;
  if (a >= 1e3) return `${Math.round(v / 1e3)} nghìn`;
  return fmt(v);
};
const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(v));
  const m = v / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
};
const pct = (v: number, max: number) => `${max > 0 ? Math.max(0, (v / max) * 100) : 0}%`;
/** Độ dài thanh ngang: chừa ~120px bên phải cho nhãn số tiền để nhãn không tràn khung. */
const barW = (v: number, max: number) => `calc((100% - 120px) * ${max > 0 ? Math.max(0, v / max) : 0})`;
const addMonths = (ym: string, k: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const my = (ym: string) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;

// ---------- Khung chung ----------
type View = 'chart' | 'table';
const ViewSwitch: React.FC<{ value: View; onChange: (v: View) => void }> = ({ value, onChange }) => (
  <Segmented
    options={[
      { key: 'chart', label: 'Biểu đồ' },
      { key: 'table', label: 'Bảng' },
    ]}
    value={value}
    onChange={onChange}
  />
);
const Legend: React.FC<{ items: { color: string; label: string }[] }> = ({ items }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-600">
    {items.map((it) => (
      <span key={it.label} className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-[2px]" style={{ background: it.color }} />
        {it.label}
      </span>
    ))}
  </div>
);
const Empty: React.FC<{ text: string }> = ({ text }) => <div className="py-10 text-center text-[12px] text-slate-400">{text}</div>;
const DataTable: React.FC<{ head: string[]; rows: (string | number)[][]; total?: (string | number)[] }> = ({ head, rows, total }) => (
  <table className={erp.table}>
    <thead>
      <tr>
        {head.map((h, i) => (
          <th key={h} className={`${erp.th} ${i ? 'text-right' : 'text-left'}`}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((r, i) => (
        <tr key={i} className={erp.tr}>
          {r.map((c, j) => (
            <td key={j} className={`${erp.td} ${j ? erp.num : ''}`}>
              {typeof c === 'number' ? fmt(c) : c}
            </td>
          ))}
        </tr>
      ))}
      {total && (
        <tr className={erp.totalRow}>
          {total.map((c, j) => (
            <td key={j} className={`${erp.td} ${j ? erp.num : ''}`}>
              {typeof c === 'number' ? fmt(c) : c}
            </td>
          ))}
        </tr>
      )}
    </tbody>
  </table>
);

/** Ô ghi chú khi rê chuột — đặt theo vị trí chuột trong khung biểu đồ, lật sang trái khi gần mép phải. */
type Tip = { x: number; y: number; w: number; body: React.ReactNode } | null;
const useTip = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip>(null);
  const show = (e: React.MouseEvent, body: React.ReactNode) => {
    const b = ref.current?.getBoundingClientRect();
    if (b) setTip({ x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, body });
  };
  const node = tip && (
    <div
      className="absolute z-20 pointer-events-none bg-white border border-slate-300 rounded-[4px] shadow-lg px-2.5 py-2 text-[11.5px] text-slate-700 min-w-[190px]"
      style={{ top: tip.y + 14, ...(tip.x > tip.w - 230 ? { right: tip.w - tip.x + 12 } : { left: tip.x + 12 }) }}
    >
      {tip.body}
    </div>
  );
  return { ref, show, hide: () => setTip(null), node };
};
const TipRow: React.FC<{ color?: string; label: string; value: string; strong?: boolean }> = ({ color, label, value, strong }) => (
  <div className={`flex items-center justify-between gap-4 ${strong ? 'font-semibold text-slate-800 border-t border-slate-200 mt-1 pt-1' : ''}`}>
    <span className="inline-flex items-center gap-1.5">
      {color && <span className="w-2 h-2 rounded-[2px]" style={{ background: color }} />}
      {label}
    </span>
    <span className="tabular-nums">{value}</span>
  </div>
);

// ---------- Biểu đồ cột dọc theo đơn vị tỷ đồng (Đến hạn 7 ngày tới / Đến hạn hôm nay) ----------
type VBar = {
  key: string;
  label: string;
  tipTitle: string;
  value: number;
  n: number;
  strong?: boolean;
  tipSub?: string;
  tipExtra?: [string, string][];
  /** Công nợ thuộc cột này (để tính thông tin phụ). */
  match?: (r: Receivable) => boolean;
  /** Số liệu của ngày so sánh (khi có chọn "So với"). */
  cmp?: number;
  cmpN?: number;
  cmpTitle?: string;
};
const GRAY = '#aab1bc';
/** Chênh lệch ngắn: ▲ đỏ = tăng (công nợ / rủi ro tăng), ▼ xanh = giảm. */
const DeltaInline: React.FC<{ d: number; full?: boolean }> = ({ d, full }) =>
  !Math.round(d) ? (
    <span className="text-slate-500">không đổi</span>
  ) : (
    <span className={`font-semibold tabular-nums ${d > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
      {d > 0 ? '▲ +' : '▼ −'}
      {full ? fmt(Math.abs(d)) : short(Math.abs(d))}
    </span>
  );
/** Gắn số liệu ngày so sánh vào từng cột theo key (byIndex: theo vị trí, vd 7 ngày tới); key chỉ có ở ngày so sánh được thêm vào cuối. */
const alignCmp = (bars: VBar[], cmp: VBar[] | null, byIndex = false): VBar[] => {
  if (!cmp) return bars;
  if (byIndex) return bars.map((b, i) => ({ ...b, cmp: cmp[i]?.value || 0, cmpN: cmp[i]?.n || 0, cmpTitle: cmp[i]?.tipTitle }));
  const m = new Map(cmp.map((c) => [c.key, c]));
  const out = bars.map((b) => ({ ...b, cmp: m.get(b.key)?.value || 0, cmpN: m.get(b.key)?.n || 0 }));
  cmp.filter((c) => c.value && !bars.some((b) => b.key === c.key)).forEach((c) => out.push({ ...c, value: 0, n: 0, cmp: c.value, cmpN: c.n }));
  return out;
};
/** Bước chia trục: 1 / 2 / 5 × 10^k, khoảng 8 vạch. */
const niceStep = (max: number) => {
  const raw = max / 8;
  const e = 10 ** Math.floor(Math.log10(raw));
  const m = raw / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
};
const VBarPanel: React.FC<{
  title: string;
  icon: React.ElementType;
  color: string;
  bars: VBar[];
  head: string;
  note: string;
  testId: string;
  empty: string;
  filter: React.ReactNode;
  /** Nhãn của số tổng (vd "Tổng 10 KH đứng đầu" khi chỉ hiện một phần). */
  totalLabel?: string;
  /** Khi phạm vi lọc không có số liệu: chỉ ra số liệu đang nằm ở đâu (theo toàn bộ công nợ được xem). */
  hint?: string;
  /** Có chọn "So với": nhãn 2 thời điểm (ngày chốt / ngày so sánh). */
  curLabel?: string;
  cmpLabel?: string;
}> = ({ title, icon, color, bars, head, note, testId, empty, filter, totalLabel = 'Tổng', hint, curLabel = 'Hiện tại', cmpLabel }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
  const B = 1e9; // trục tính theo tỷ đồng
  const cmpOn = !!cmpLabel;
  const max = Math.max(0, ...bars.map((b) => Math.max(b.value, cmpOn ? b.cmp || 0 : 0))) / B;
  const step = max > 0 ? niceStep(max) : 0.01;
  const top = (Math.floor(max / step + 1e-9) + 1) * step;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const total = bars.reduce((s0, b) => s0 + b.value, 0);
  const nTotal = bars.reduce((s0, b) => s0 + b.n, 0);
  const cTotal = bars.reduce((s0, b) => s0 + (b.cmp || 0), 0);
  const cN = bars.reduce((s0, b) => s0 + (b.cmpN || 0), 0);
  return (
    <Panel title={title} icon={icon} actions={<ViewSwitch value={view} onChange={setView} />}>
      {filter}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>{note}</span>
        <span>
          {totalLabel} <b className="text-slate-700">{fmt(total)}</b> · {nTotal} khoản
        </span>
      </div>
      {cmpOn && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500" data-testid={`${testId}-cmp`}>
          <Legend
            items={[
              { color: GRAY, label: cmpLabel! },
              { color, label: curLabel },
            ]}
          />
          <span>
            {cmpLabel}: <b className="text-slate-700">{fmt(cTotal)}</b> · {cN} khoản · chênh lệch <DeltaInline d={total - cTotal} full />
          </span>
        </div>
      )}
      {!nTotal && !(cmpOn && cN) ? (
        <div className="py-12 text-center" data-testid={`${testId}-empty`}>
          <div className="text-[12.5px] text-slate-500">{empty} trong phạm vi đang lọc.</div>
          {hint && <div className="mt-1.5 text-[12px] text-slate-600">{hint}</div>}
        </div>
      ) : view === 'table' ? (
        cmpOn ? (
          <DataTable
            head={[head, `${cmpLabel} (VNĐ)`, `${curLabel} (VNĐ)`, 'Chênh lệch', 'Số khoản (so sánh → hiện)']}
            rows={bars.map((b) => [b.tipTitle, b.cmp || 0, b.value, b.value - (b.cmp || 0), `${b.cmpN || 0} → ${b.n}`])}
            total={[totalLabel, cTotal, total, total - cTotal, `${cN} → ${nTotal}`]}
          />
        ) : (
          <DataTable
            head={[head, 'Số khoản', 'Số tiền còn phải thu (VNĐ)']}
            rows={bars.map((b) => [b.tipTitle, String(b.n), b.value])}
            total={[totalLabel, String(nTotal), total]}
          />
        )
      ) : (
        <div ref={tip.ref} className="relative" onMouseLeave={tip.hide} data-testid={testId}>
          <div className="grid grid-cols-[44px_minmax(0,1fr)] pt-3">
            <div className="relative h-[230px]">
              {ticks.map((t) => (
                <span key={t} className="absolute right-2 translate-y-1/2 text-[10.5px] text-slate-500 tabular-nums" style={{ bottom: pct(t, top) }}>
                  {t.toFixed(dec)}
                </span>
              ))}
            </div>
            <div className="relative h-[230px] border-b border-l border-slate-400">
              {ticks.slice(1).map((t) => (
                <span key={t} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{ bottom: pct(t, top) }} />
              ))}
              <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, bars.length)}, minmax(0, 1fr))` }}>
                {bars.map((b) => (
                  <div
                    key={b.key}
                    className="relative flex items-end justify-center gap-[2px] h-full hover:bg-slate-50"
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{b.tipTitle}</div>
                          {b.tipSub && <div className="text-slate-500 mb-1 max-w-[260px]">{b.tipSub}</div>}
                          {cmpOn && <TipRow color={GRAY} label={`${b.cmpTitle ? `${b.cmpTitle} · ` : ''}${cmpLabel} (${b.cmpN || 0} khoản)`} value={fmt(b.cmp || 0)} />}
                          <TipRow color={color} label={`${cmpOn ? `${curLabel} ` : 'Còn phải thu '}(${b.n} khoản)`} value={fmt(b.value)} />
                          {cmpOn && <TipRow label="Chênh lệch" value={`${b.value - (b.cmp || 0) > 0 ? '+' : ''}${fmt(b.value - (b.cmp || 0))}`} strong />}
                          {b.tipExtra?.map(([k, v]) => (
                            <TipRow key={k} label={k} value={v} />
                          ))}
                          <TipRow label="Quy đổi" value={`${(b.value / B).toLocaleString('en-US', { maximumFractionDigits: 3 })} tỷ`} />
                        </>,
                      )
                    }
                    data-testid={`${testId}-bar`}
                  >
                    {cmpOn && (b.cmp || 0) > 0 && <span className="w-[30%] max-w-[30px] rounded-t-[4px]" style={{ height: pct((b.cmp || 0) / B, top), background: GRAY }} />}
                    {b.value > 0 && (
                      <span className={`${cmpOn ? 'w-[30%] max-w-[30px]' : 'w-[56%] max-w-[56px]'} rounded-t-[4px]`} style={{ height: pct(b.value / B, top), background: color }} />
                    )}
                  </div>
                ))}
              </div>
            </div>
            <span />
            <div className="grid pt-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, bars.length)}, minmax(0, 1fr))` }}>
              {bars.map((b) => (
                <span
                  key={b.key}
                  className={`text-center text-[11px] leading-tight px-0.5 line-clamp-2 break-words ${b.strong ? 'font-bold text-[#1f5fa8]' : 'text-slate-600'}`}
                  title={b.tipTitle}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

// ---------- Biểu đồ tròn (Tổng số dư phải thu) ----------
type Slice = { key: string; label: string; value: number; n: number; color: string };
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z`;
};
const PieSvg: React.FC<{ slices: Slice[]; size: number; label: string; onHover: (e: React.MouseEvent, x: Slice) => void }> = ({ slices, size, label, onHover }) => {
  const total = slices.reduce((s0, x) => s0 + x.value, 0);
  let a = 0;
  const arcs = slices
    .filter((x) => x.value > 0)
    .map((x) => {
      const a0 = a;
      a += (x.value / total) * Math.PI * 2;
      return { ...x, a0, a1: a };
    });
  return (
    <svg viewBox="0 0 220 220" style={{ width: size, height: size }} className="shrink-0" role="img" aria-label={label}>
      {!total ? (
        <circle cx="110" cy="110" r="104" fill="#e5e7eb" />
      ) : arcs.length === 1 ? (
        <circle cx="110" cy="110" r="104" fill={arcs[0].color} onMouseMove={(e) => onHover(e, arcs[0])} />
      ) : (
        arcs.map((x) => (
          <path
            key={x.key}
            d={arcPath(110, 110, 104, x.a0, x.a1)}
            fill={x.color}
            stroke="#fff"
            strokeWidth={2}
            strokeLinejoin="round"
            className="hover:opacity-85 cursor-default"
            onMouseMove={(e) => onHover(e, x)}
            data-testid="rec-chart-pie-slice"
          />
        ))
      )}
    </svg>
  );
};
const PiePanel: React.FC<{ title: string; slices: Slice[]; note: string; filter: React.ReactNode; cmpSlices?: Slice[] | null; curLabel?: string; cmpLabel?: string }> = ({
  title,
  slices,
  note,
  filter,
  cmpSlices,
  curLabel = 'Hiện tại',
  cmpLabel = '',
}) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
  const cmpOn = !!cmpSlices;
  const sumOf = (xs: Slice[]) => xs.reduce((s0, x) => s0 + x.value, 0);
  const total = sumOf(slices);
  const nTotal = slices.reduce((s0, x) => s0 + x.n, 0);
  const cTotal = cmpSlices ? sumOf(cmpSlices) : 0;
  const cN = cmpSlices ? cmpSlices.reduce((s0, x) => s0 + x.n, 0) : 0;
  const shareOf = (v: number, t: number) => (t ? `${(Math.round((v / t) * 1000) / 10).toLocaleString('en-US')}%` : '0%');
  const share = (v: number) => shareOf(v, total);
  const B = 1e9;
  const cmpOf = (x: Slice) => cmpSlices?.find((c) => c.key === x.key);
  const tipBody = (x: Slice) => {
    const c = cmpOf(x);
    return (
      <>
        <div className="font-semibold text-slate-800 mb-1">{x.label}</div>
        {cmpOn && c && <TipRow color={GRAY} label={`${cmpLabel} (${c.n} khoản)`} value={`${fmt(c.value)} · ${shareOf(c.value, cTotal)}`} />}
        <TipRow color={x.color} label={`${cmpOn ? curLabel : 'Còn phải thu'} (${x.n} khoản)`} value={`${fmt(x.value)}${cmpOn ? ` · ${share(x.value)}` : ''}`} />
        {cmpOn && c ? (
          <TipRow label="Chênh lệch" value={`${x.value - c.value > 0 ? '+' : ''}${fmt(x.value - c.value)}`} strong />
        ) : (
          <>
            <TipRow label="Quy đổi" value={`${(x.value / B).toLocaleString('en-US', { maximumFractionDigits: 3 })} tỷ`} />
            <TipRow label="Tỷ trọng" value={share(x.value)} />
          </>
        )}
      </>
    );
  };
  // hover trên hình tròn của ngày so sánh: hiện đúng phần đó (theo key)
  const hoverCmp = (e: React.MouseEvent, c: Slice) => tip.show(e, tipBody(slices.find((x) => x.key === c.key) || c));
  return (
    <Panel title={title} icon={PieChart} actions={<ViewSwitch value={view} onChange={setView} />}>
      {filter}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>{note}</span>
        <span>
          Tổng <b className="text-slate-700">{fmt(total)}</b> · {nTotal} khoản
        </span>
      </div>
      {cmpOn && (
        <div className="flex justify-end mb-1 text-[11.5px] text-slate-500" data-testid="rec-chart-pie-cmp">
          <span>
            {cmpLabel}: <b className="text-slate-700">{fmt(cTotal)}</b> · {cN} khoản · chênh lệch <DeltaInline d={total - cTotal} full />
          </span>
        </div>
      )}
      {view === 'table' ? (
        cmpOn ? (
          <DataTable
            head={['Nhóm', `${cmpLabel} (VNĐ)`, `${curLabel} (VNĐ)`, 'Chênh lệch', 'Số khoản (so sánh → hiện)']}
            rows={slices.map((x) => [x.label, cmpOf(x)?.value || 0, x.value, x.value - (cmpOf(x)?.value || 0), `${cmpOf(x)?.n || 0} → ${x.n}`])}
            total={['Tổng', cTotal, total, total - cTotal, `${cN} → ${nTotal}`]}
          />
        ) : (
          <DataTable
            head={['Nhóm', 'Số khoản', 'Số dư phải thu (VNĐ)', 'Tỷ trọng']}
            rows={slices.map((x) => [x.label, String(x.n), x.value, share(x.value)])}
            total={['Tổng', String(nTotal), total, total ? '100%' : '0%']}
          />
        )
      ) : !total && !cTotal ? (
        <Empty text="Không còn công nợ phải thu trong phạm vi này" />
      ) : (
        <div ref={tip.ref} className="relative flex flex-wrap items-center justify-center gap-x-8 gap-y-3 min-h-[262px]" onMouseLeave={tip.hide} data-testid="rec-chart-pie">
          {cmpOn ? (
            <div className="flex items-end gap-5">
              <figure className="flex flex-col items-center gap-1">
                <PieSvg slices={cmpSlices!} size={150} label={cmpLabel} onHover={hoverCmp} />
                <figcaption className="text-[11px] text-slate-500">{cmpLabel}</figcaption>
              </figure>
              <figure className="flex flex-col items-center gap-1">
                <PieSvg slices={slices} size={170} label={curLabel} onHover={(e, x) => tip.show(e, tipBody(x))} />
                <figcaption className="text-[11px] font-semibold text-slate-700">{curLabel}</figcaption>
              </figure>
            </div>
          ) : (
            <PieSvg slices={slices} size={220} label={title} onHover={(e, x) => tip.show(e, tipBody(x))} />
          )}
          <div className="space-y-2 text-[12px]">
            {slices.map((x) => {
              const c = cmpOf(x);
              return (
                <div key={x.key} className="grid grid-cols-[12px_auto] gap-x-2 items-start" onMouseMove={(e) => tip.show(e, tipBody(x))}>
                  <span className="w-2.5 h-2.5 mt-[3px] rounded-[2px]" style={{ background: x.color }} />
                  <span>
                    <span className="text-slate-700">{x.label}</span>
                    <span className="block text-[11.5px] text-slate-500 tabular-nums">
                      {short(x.value)} · {share(x.value)} · {x.n} khoản
                    </span>
                    {cmpOn && (
                      <span className="block text-[11px] text-slate-500 tabular-nums">
                        so với {short(c?.value || 0)} · <DeltaInline d={x.value - (c?.value || 0)} />
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

/** Thứ tự khối trên trục (giống mẫu); khối khác có trong dữ liệu xếp sau; cuối cùng là "Chưa gán khối". */
const DIV_ORDER = ['G1', 'G2', 'G3', 'G4', 'GPDV', 'BFSI'];
const NO_DIV = 'Chưa gán khối';
const DOW = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const addDaysIso = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};

// ---------- Bộ lọc riêng của từng biểu đồ: Khối → Dự án → Năm ----------
const divRank = (d: string) => (DIV_ORDER.includes(d) ? DIV_ORDER.indexOf(d) : 100);
/**
 * Bộ lọc riêng của từng biểu đồ: Khối → Dự án → Ngày chốt.
 * Ngày chốt = hôm nay ⇒ số liệu hiện tại; ngày quá khứ ⇒ số liệu chốt lúc 23:00 ngày đó (snapshotOf), và mọi mốc "hôm nay"
 * của biểu đồ (quá hạn, đến hạn hôm nay, 7 ngày tới, tháng hiện tại) tính theo ngày chốt.
 */
/** noCompare: biểu đồ không có ô "So với" (biểu đồ theo tháng đã thể hiện diễn biến theo thời gian). */
const useChartFilter = (all: Receivable[], id: string, noCompare = false) => {
  const today = todayIso();
  const [div, setDivS] = useState('');
  const [proj, setProj] = useState('');
  const [day, setDayS] = useState(today);
  const setDay = (v: string) => setDayS(!v || v > today ? today : v);
  const past = day < today;
  /** Toàn bộ công nợ được xem, ở thời điểm chốt. */
  const { snapshotAt } = useReceivables();
  /** Ngày đã qua ⇒ số liệu đã chốt 23:00 (đóng băng, không đổi theo thao tác sau đó). */
  const base = useMemo(() => (past ? snapshotAt(day) : all), [all, day, past, snapshotAt]);
  const divOpts = useMemo(
    () => [...new Set(all.map((r) => r.division).filter(Boolean))].sort((a, b) => divRank(a) - divRank(b) || a.localeCompare(b, 'vi', { numeric: true })),
    [all],
  );
  const projOpts = useMemo(() => {
    const m = new Map<string, string>();
    all.filter((r) => !div || r.division === div).forEach((r) => r.projectCode && !m.has(r.projectCode) && m.set(r.projectCode, r.projectName));
    return [...m].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [all, div]);
  // Đổi người xem ⇒ khối / dự án đang chọn có thể không còn: bỏ chọn
  useEffect(() => {
    if (div && !divOpts.includes(div)) (setDivS(''), setProj(''));
    else if (proj && !projOpts.some((p) => p.code === proj)) setProj('');
  }, [div, proj, divOpts, projOpts]);
  const setDiv = (v: string) => (setDivS(v), setProj(''));
  const items = useMemo(() => base.filter((r) => (!div || r.division === div) && (!proj || r.projectCode === proj)), [base, div, proj]);
  const dmyOf = (d: string) => d.split('-').reverse().join('/');
  // So với: một ngày trước ngày chốt — số liệu đã chốt 23:00 ngày đó, hiện cạnh số liệu ngày chốt
  const [cmp, setCmpS] = useState('');
  const setCmp = (v: string) => setCmpS(v && v < day ? v : '');
  useEffect(() => {
    if (cmp && cmp >= day) setCmpS('');
  }, [cmp, day]);
  const cmpOn = !noCompare && !!cmp;
  const cmpItems = useMemo(
    () => (cmpOn ? snapshotAt(cmp).filter((r) => (!div || r.division === div) && (!proj || r.projectCode === proj)) : null),
    [cmpOn, cmp, snapshotAt, div, proj],
  );
  const curLabel = past ? `Chốt 23:00 ${dmyOf(day)}` : 'Hiện tại';
  const cmpLabel = cmpOn ? `Chốt 23:00 ${dmyOf(cmp)}` : '';
  const scopeText = [div ? `Khối ${div}` : 'Toàn công ty', proj && `Dự án ${proj}`, past && `chốt 23:00 ${dmyOf(day)}`].filter(Boolean).join(' · ');
  const active = !!(div || proj || past || cmpOn);
  const node = (
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 -mx-3 -mt-3 mb-2.5 px-3 py-1.5 bg-[#f3f6fa] border-b border-slate-200 text-[12px] text-slate-600"
      data-testid={`${id}-filter`}
    >
      <Filter size={12} className="text-[#1f5fa8] shrink-0" />
      <span className="flex items-center gap-1.5">
        Khối
        <SearchSelect
          value={div}
          onChange={setDiv}
          options={divOpts.map((d) => ({ value: d, label: d }))}
          allLabel="Toàn công ty"
          placeholder="Tìm khối…"
          className="w-28"
          menuWidth={200}
          testId={`${id}-f-div`}
        />
      </span>
      <span className="flex items-center gap-1.5">
        Dự án
        <SearchSelect
          value={proj}
          onChange={setProj}
          options={projOpts.map((c) => ({ value: c.code, label: c.code, sub: c.name }))}
          allLabel={`Tất cả dự án (${projOpts.length})`}
          placeholder="Tìm mã / tên dự án…"
          className="w-40"
          menuWidth={340}
          testId={`${id}-f-proj`}
        />
      </span>
      <span className="flex items-center gap-1.5" title="Chọn một ngày trong quá khứ để xem số liệu chốt lúc 23:00 ngày đó; hôm nay = số liệu hiện tại">
        Ngày chốt
        <input
          type="date"
          value={day}
          max={today}
          onChange={(e) => setDay(e.target.value)}
          className={`${erp.input} h-7 text-[12px] w-[132px] ${past ? 'border-amber-400 bg-amber-50 text-amber-900' : ''}`}
          data-testid={`${id}-f-day`}
        />
      </span>
      {!noCompare && (
        <span className="flex items-center gap-1.5" title="So sánh với số liệu đã chốt 23:00 của một ngày trước ngày chốt">
          So với
          <input
            type="date"
            value={cmp}
            max={addDaysIso(day, -1)}
            onChange={(e) => setCmp(e.target.value)}
            className={`${erp.input} h-7 text-[12px] w-[132px] ${cmpOn ? 'border-slate-400 bg-slate-100 text-slate-800' : 'text-slate-400'}`}
            data-testid={`${id}-f-cmp`}
          />
          {cmpOn && (
            <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setCmpS('')} title="Bỏ so sánh" data-testid={`${id}-f-cmp-clear`}>
              ✕
            </button>
          )}
        </span>
      )}
      {active && (
        <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setDiv(''), setDay(today), setCmpS(''))} data-testid={`${id}-f-clear`}>
          Bỏ lọc
        </button>
      )}
    </div>
  );
  return { div, proj, day, past, asOf: day, setDiv, setProj, base, items, scopeText, node, cmp: cmpOn ? cmp : '', cmpItems, curLabel, cmpLabel };
};

const sumRem = (xs: Receivable[]) => xs.reduce((s0, r) => s0 + remainingOf(r), 0);
const openOf = (xs: Receivable[]) => xs.filter((r) => remainingOf(r) > 0);
/** Quá hạn tính theo "Hạn TT theo quy định" đang áp dụng — đã đổi hạn thì lấy hạn mới nhất (số lần đổi vẫn đếm ở biểu đồ đổi hạn). */
const lateOf = (r: Receivable, today: string) => daysBetween(r.dueDate, today);
const isOver = (r: Receivable, today: string) => !!r.dueDate && lateOf(r, today) > 0;
/**
 * Cột theo khối khi chưa chọn khối: đủ các khối (kể cả 0) + "Chưa gán khối".
 * Đã chọn khối ⇒ cột theo dự án của khối đó (đã chọn dự án ⇒ 1 cột dự án) — để lọc xuống vẫn thấy được chi tiết.
 */
const divBars = (items: Receivable[], fDiv: string, pick: (r: Receivable) => boolean): VBar[] => {
  const open = openOf(items);
  if (fDiv) {
    const m = new Map<string, string>();
    items.forEach((r) => r.projectCode && !m.has(r.projectCode) && m.set(r.projectCode, r.projectName));
    return [...m]
      .map(([code, name]) => {
        const match = (r: Receivable) => r.projectCode === code;
        const xs = open.filter((r) => pick(r) && match(r));
        return { key: code, label: code, tipTitle: `${code} — ${name}`, value: sumRem(xs), n: xs.length, match };
      })
      .sort((x, y) => y.value - x.value || x.key.localeCompare(y.key, 'vi', { numeric: true }))
      .slice(0, 12);
  }
  const present = [...new Set(items.map((r) => r.division || NO_DIV))];
  const others = present.filter((d) => d !== NO_DIV && !DIV_ORDER.includes(d)).sort((x, y) => x.localeCompare(y, 'vi', { numeric: true }));
  return [...DIV_ORDER, ...others, NO_DIV].map((d) => {
    const match = (r: Receivable) => (r.division || NO_DIV) === d;
    const xs = open.filter((r) => pick(r) && match(r));
    return { key: d, label: d, tipTitle: d === NO_DIV ? d : `Khối ${d}`, value: sumRem(xs), n: xs.length, match };
  });
};
/** Gợi ý khi phạm vi lọc không có số liệu: liệt kê khối đang có số liệu (trên toàn bộ công nợ được xem). */
const whereHint = (all: Receivable[], pick: (r: Receivable) => boolean) => {
  const m = new Map<string, { v: number; n: number }>();
  openOf(all)
    .filter(pick)
    .forEach((r) => {
      const k = r.division || NO_DIV;
      const g = m.get(k) || { v: 0, n: 0 };
      g.v += remainingOf(r);
      g.n++;
      m.set(k, g);
    });
  if (!m.size) return 'Toàn công ty hiện cũng không có khoản nào.';
  return `Toàn công ty đang có ở: ${[...m]
    .sort((a, b) => b[1].v - a[1].v)
    .map(([k, g]) => `${k === NO_DIV ? k : `Khối ${k}`} ${fmt(g.v)} (${g.n} khoản)`)
    .join(' · ')}.`;
};
type ChartProps = { all: Receivable[] };

// 1. Tổng số dư phải thu: Đã quá hạn / Chưa quá hạn / Thiếu hạn gốc
const TotalPieChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-pie');
  const today = f.asOf;
  const mk = (items: Receivable[], d: string): Slice[] => {
    const open = openOf(items);
    const miss = open.filter((r) => !r.dueDate);
    const over = open.filter((r) => isOver(r, d));
    const ok = open.filter((r) => !!r.dueDate && lateOf(r, d) <= 0);
    const sl = (key: string, label: string, xs: Receivable[], color: string): Slice => ({ key, label, color, n: xs.length, value: sumRem(xs) });
    return [sl('over', 'Đã quá hạn', over, C.over), sl('ok', 'Chưa quá hạn', ok, C.ok), sl('miss', 'Thiếu hạn gốc', miss, C.missing)];
  };
  const slices = useMemo(() => mk(f.items, today), [f.items, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmpSlices = useMemo(() => (f.cmpItems ? mk(f.cmpItems, f.cmp) : null), [f.cmpItems, f.cmp]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <PiePanel
      title="Tổng số dư phải thu (tỷ đồng)"
      slices={slices}
      cmpSlices={cmpSlices}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel}
      note={`${f.scopeText} · gồm thuế`}
      filter={f.node}
    />
  );
};

// 2. Quá hạn theo hạn gốc theo khối
const OverDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-overdiv');
  const today = f.asOf;
  const bars = useMemo(
    () =>
      alignCmp(
        divBars(f.items, f.div, (r) => isOver(r, today)),
        f.cmpItems ? divBars(f.cmpItems, f.div, (r) => isOver(r, f.cmp)) : null,
      ),
    [f.items, f.div, today, f.cmpItems, f.cmp],
  );
  return (
    <VBarPanel
      title="Quá hạn theo hạn gốc (tỷ đồng)"
      icon={AlarmClockOff}
      color={C.overDiv}
      bars={bars}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Hạn TT theo quy định (mới nhất) đã qua · ${f.scopeText}`}
      testId="rec-chart-overdiv"
      empty="Không có công nợ quá hạn theo hạn gốc"
      hint={whereHint(f.base, (r) => isOver(r, today))}
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
    />
  );
};

// 3. Đến hạn trong 7 ngày tới: từng ngày từ ngày mai đến hôm nay + 7 (hôm nay xem ở biểu đồ bên cạnh)
const Next7Chart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-next7');
  const today = f.asOf;
  const mk = (items: Receivable[], base: string): VBar[] => {
    const open = openOf(items);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysIso(base, i + 1);
      const xs = open.filter((r) => r.dueDate === d);
      const dow = DOW[new Date(`${d}T00:00:00Z`).getUTCDay()];
      return { key: d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, tipTitle: `${dow}, ${d.split('-').reverse().join('/')}`, value: sumRem(xs), n: xs.length };
    });
  };
  // So sánh theo vị trí: ngày +1 … +7 của mỗi mốc
  const bars: VBar[] = useMemo(() => alignCmp(mk(f.items, today), f.cmpItems ? mk(f.cmpItems, f.cmp) : null, true), [f.items, today, f.cmpItems, f.cmp]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <VBarPanel
      title="Đến hạn trong 7 ngày tới (tỷ đồng)"
      icon={CalendarClock}
      color={C.week}
      bars={bars}
      head="Ngày đến hạn"
      note={`Từ ${bars[0].label} đến ${bars[6].label} · ${f.scopeText}`}
      testId="rec-chart-next7"
      empty="Không có công nợ đến hạn trong 7 ngày tới"
      hint={whereHint(f.base, (r) => r.dueDate > today && r.dueDate <= addDaysIso(today, 7))}
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
    />
  );
};

// 4. Đến hạn hôm nay theo khối
const TodayDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-today');
  const today = f.asOf;
  const bars = useMemo(
    () =>
      alignCmp(
        divBars(f.items, f.div, (r) => r.dueDate === today),
        f.cmpItems ? divBars(f.cmpItems, f.div, (r) => r.dueDate === f.cmp) : null,
      ),
    [f.items, f.div, today, f.cmpItems, f.cmp],
  );
  return (
    <VBarPanel
      title="Đến hạn hôm nay (tỷ đồng)"
      icon={CalendarCheck}
      color={C.today}
      bars={bars}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Hạn TT ${today.split('-').reverse().join('/')} · ${f.scopeText}`}
      testId="rec-chart-today"
      empty="Không có công nợ đến hạn hôm nay"
      hint={whereHint(f.base, (r) => r.dueDate === today)}
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
    />
  );
};

// 8. Top 10 khách hàng theo số dư phải thu
type CustOf = (r: Receivable) => { code: string; name: string };
const TopCustomerChart: React.FC<ChartProps & { custOf: CustOf }> = ({ all, custOf }) => {
  const f = useChartFilter(all, 'rec-chart-topcust');
  const nCust = useRef(0);
  const bars: VBar[] = useMemo(() => {
    const cm = new Map<string, { v: number; n: number }>();
    (f.cmpItems ? openOf(f.cmpItems) : []).forEach((r) => {
      const k = custOf(r).code || '(Chưa có mã KH)';
      const g = cm.get(k) || { v: 0, n: 0 };
      g.v += remainingOf(r);
      g.n++;
      cm.set(k, g);
    });
    const m = new Map<string, { code: string; name: string; value: number; n: number; projs: Set<string> }>();
    openOf(f.items).forEach((r) => {
      const c = custOf(r);
      const k = c.code || '(Chưa có mã KH)';
      const g = m.get(k) || { code: k, name: c.name, value: 0, n: 0, projs: new Set<string>() };
      g.value += remainingOf(r);
      g.n++;
      g.projs.add(r.projectCode);
      m.set(k, g);
    });
    nCust.current = m.size;
    return [...m.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
      .map((g) => ({
        key: g.code,
        label: (g.name || g.code).replace(/^CÔNG TY CỔ PHẦN\s+/i, 'CTCP ').replace(/^CÔNG TY TNHH\s+/i, 'TNHH '),
        tipTitle: g.name ? `${g.code} — ${g.name}` : g.code,
        value: g.value,
        n: g.n,
        tipExtra: [['Số dự án', String(g.projs.size)]] as [string, string][],
        cmp: cm.get(g.code)?.v || 0,
        cmpN: cm.get(g.code)?.n || 0,
      }));
  }, [f.items, f.cmpItems, custOf]);
  return (
    <VBarPanel
      title="Top 10 khách hàng theo số dư (tỷ đồng)"
      icon={Users}
      color={C.top}
      bars={bars}
      head="Khách hàng"
      note={`Số dư còn phải thu, gồm thuế · ${f.scopeText}`}
      testId="rec-chart-topcust"
      empty="Không còn công nợ phải thu"
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
      totalLabel={nCust.current > 10 ? `Tổng 10 / ${nCust.current} KH` : 'Tổng'}
    />
  );
};

// 9. Khoản đổi hạn thu từ 3 lần trở lên: cột "Hạn TT theo quy định" bị đổi ≥ 3 lần (Điều chỉnh lịch thanh toán hoặc Sửa thông tin)
const RESCHED_MIN = 3;
const ReschedDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-resched');
  const bars = useMemo(
    () =>
      divBars(f.items, f.div, (r) => dueChangesOf(r) >= RESCHED_MIN).map((b) => {
        const xs = openOf(f.items).filter((r) => dueChangesOf(r) >= RESCHED_MIN && !!b.match?.(r));
        return { ...b, tipExtra: xs.length ? ([['Số lần đổi hạn nhiều nhất', `${Math.max(...xs.map(dueChangesOf))} lần`]] as [string, string][]) : undefined };
      }),
    [f.items, f.div],
  );
  const barsC = useMemo(() => alignCmp(bars, f.cmpItems ? divBars(f.cmpItems, f.div, (r) => dueChangesOf(r) >= RESCHED_MIN) : null), [bars, f.cmpItems, f.div]);
  return (
    <VBarPanel
      title="Khoản đổi hạn thu từ 3 lần trở lên (tỷ đồng)"
      icon={History}
      color={C.overDiv}
      bars={barsC}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Hạn TT theo quy định đã đổi ≥ ${RESCHED_MIN} lần · ${f.scopeText}`}
      testId="rec-chart-resched"
      empty={`Không có khoản nào đổi hạn thu từ ${RESCHED_MIN} lần trở lên`}
      hint={whereHint(f.base, (r) => dueChangesOf(r) >= RESCHED_MIN)}
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
    />
  );
};

// 10. Dự thu đến hạn chưa xuất hóa đơn: công nợ Dự thu, chưa có số hóa đơn, hạn TT đang áp dụng đã qua
const ForecastDueChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-forecast');
  const today = f.asOf;
  const bars = useMemo(
    () =>
      divBars(f.items, f.div, (r) => isForecastOverdue(r, today)).map((b) => {
        const xs = f.items.filter((r) => isForecastOverdue(r, today) && !!b.match?.(r));
        return { ...b, tipExtra: xs.length ? ([['Quá hạn lâu nhất', `${Math.max(...xs.map((r) => daysBetween(r.dueDate, today)))} ngày`]] as [string, string][]) : undefined };
      }),
    [f.items, f.div, today],
  );
  const barsC = useMemo(() => alignCmp(bars, f.cmpItems ? divBars(f.cmpItems, f.div, (r) => isForecastOverdue(r, f.cmp)) : null), [bars, f.cmpItems, f.div, f.cmp]);
  return (
    <VBarPanel
      title="Dự thu đến hạn chưa xuất hóa đơn (tỷ đồng)"
      icon={FileClock}
      color={C.today}
      bars={barsC}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Dự thu, chưa có số hóa đơn, đã qua hạn TT · ${f.scopeText}`}
      testId="rec-chart-forecast"
      empty="Không có dự thu nào quá hạn mà chưa xuất hóa đơn"
      hint={whereHint(f.base, (r) => isForecastOverdue(r, today))}
      filter={f.node}
      curLabel={f.curLabel}
      cmpLabel={f.cmpLabel || undefined}
    />
  );
};

const legendOkOver = [
  { color: C.ok, label: 'Chưa quá hạn' },
  { color: C.over, label: 'Quá hạn theo hạn gốc' },
];
type Level = 'div' | 'proj' | 'inv';
const LEVEL_TEXT: Record<Level, string> = { div: 'khối', proj: 'dự án', inv: 'hóa đơn' };

// 5. Số dư phải thu theo khối → dự án → hóa đơn (bấm thanh để lọc xuống)
const GroupChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-group');
  const today = f.asOf;
  const level: Level = f.proj ? 'inv' : f.div ? 'proj' : 'div';
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
  const keyOf = (r: Receivable): { key: string; label: string; sub: string } =>
    level === 'div'
      ? { key: r.division || NO_DIV, label: r.division || NO_DIV, sub: '' }
      : level === 'proj'
        ? { key: r.projectCode, label: r.projectCode, sub: r.projectName }
        : { key: r.id, label: r.invoiceNo ? `HĐ ${r.invoiceNo}` : r.forecast ? 'Dự thu' : 'Chưa có số HĐ', sub: r.content };
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; label: string; sub: string; ok: number; over: number; n: number; nOver: number }>();
    openOf(f.items).forEach((r) => {
      const k = keyOf(r);
      const g = m.get(k.key) || { ...k, ok: 0, over: 0, n: 0, nOver: 0 };
      const rem = remainingOf(r);
      if (isOver(r, today)) {
        g.over += rem;
        g.nOver++;
      } else g.ok += rem;
      g.n++;
      m.set(k.key, g);
    });
    const xs = [...m.values()].sort((a, b) => b.ok + b.over - (a.ok + a.over));
    if (xs.length <= 9) return xs;
    const rest = xs.slice(8);
    const other = rest.reduce((s0, g) => ({ ...s0, ok: s0.ok + g.ok, over: s0.over + g.over, n: s0.n + g.n, nOver: s0.nOver + g.nOver }), {
      key: '',
      label: `Khác (${rest.length} ${LEVEL_TEXT[level]})`,
      sub: '',
      ok: 0,
      over: 0,
      n: 0,
      nOver: 0,
    });
    return [...xs.slice(0, 8), other];
  }, [f.items, level, today]); // eslint-disable-line react-hooks/exhaustive-deps
  // So với: số dư của cùng nhóm ở ngày so sánh ("Khác" = phần còn lại)
  const cmpOf = useMemo(() => {
    if (!f.cmpItems) return null;
    const m = new Map<string, number>();
    openOf(f.cmpItems).forEach((r) => {
      const k = keyOf(r).key;
      m.set(k, (m.get(k) || 0) + remainingOf(r));
    });
    const all = [...m.values()].reduce((x, y) => x + y, 0);
    const shown = groups.filter((x) => x.key).reduce((x, y) => x + (m.get(y.key) || 0), 0);
    return (key: string) => (key ? m.get(key) || 0 : all - shown);
  }, [f.cmpItems, groups, level]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmpTotal = f.cmpItems ? sumRem(f.cmpItems) : 0;
  const gMax = Math.max(0, ...groups.map((g) => Math.max(g.ok + g.over, cmpOf ? cmpOf(g.key) : 0)));
  const totOk = groups.reduce((s0, g) => s0 + g.ok, 0);
  const totOver = groups.reduce((s0, g) => s0 + g.over, 0);
  const canDrill = level !== 'inv';
  const drill = (key: string) => (tip.hide(), level === 'div' ? f.setDiv(key) : f.setProj(key));
  return (
    <Panel title={`Số dư phải thu theo ${LEVEL_TEXT[level]}`} icon={Layers} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <Legend items={legendOkOver} />
        <span className="text-[11.5px] text-slate-500">
          {f.scopeText} · tổng <b className="text-slate-700">{fmt(totOk + totOver)}</b>
        </span>
      </div>
      {cmpOf && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11.5px] text-slate-500">
          <Legend items={[{ color: GRAY, label: `Thanh mảnh: ${f.cmpLabel}` }]} />
          <span>
            {f.cmpLabel}: <b className="text-slate-700">{fmt(cmpTotal)}</b> · chênh lệch <DeltaInline d={totOk + totOver - cmpTotal} full />
          </span>
        </div>
      )}
      {!groups.length ? (
        <Empty text="Không còn công nợ phải thu trong phạm vi này" />
      ) : view === 'table' ? (
        <DataTable
          head={[
            LEVEL_TEXT[level][0].toUpperCase() + LEVEL_TEXT[level].slice(1),
            'Số khoản',
            'Chưa quá hạn',
            'Quá hạn theo hạn gốc',
            'Tổng số dư',
            ...(cmpOf ? [`${f.cmpLabel}`, 'Chênh lệch'] : []),
          ]}
          rows={groups.map((g) => [
            g.sub ? `${g.label} — ${g.sub}` : g.label,
            String(g.n),
            g.ok,
            g.over,
            g.ok + g.over,
            ...(cmpOf ? [cmpOf(g.key), g.ok + g.over - cmpOf(g.key)] : []),
          ])}
          total={['Tổng', String(groups.reduce((s0, g) => s0 + g.n, 0)), totOk, totOver, totOk + totOver, ...(cmpOf ? [cmpTotal, totOk + totOver - cmpTotal] : [])]}
        />
      ) : (
        <div ref={tip.ref} className="relative" onMouseLeave={tip.hide}>
          <div className="space-y-0.5">
            {groups.map((g) => {
              const can = canDrill && !!g.key && g.key !== NO_DIV;
              return (
                <div
                  key={g.key || 'other'}
                  className={`grid grid-cols-[150px_minmax(0,1fr)] items-center gap-2 py-1 px-1 rounded-[3px] ${can ? 'cursor-pointer hover:bg-[#eaf2fc]' : 'hover:bg-slate-50'}`}
                  onMouseMove={(e) =>
                    tip.show(
                      e,
                      <>
                        <div className="font-semibold text-slate-800 mb-1">{g.label}</div>
                        {g.sub && <div className="text-slate-500 mb-1 max-w-[260px] truncate">{g.sub}</div>}
                        <TipRow color={C.ok} label="Chưa quá hạn" value={fmt(g.ok)} />
                        <TipRow color={C.over} label={`Quá hạn (${g.nOver} khoản)`} value={fmt(g.over)} />
                        <TipRow label={`Tổng số dư (${g.n} khoản)`} value={fmt(g.ok + g.over)} strong />
                        {cmpOf && <TipRow color={GRAY} label={f.cmpLabel} value={fmt(cmpOf(g.key))} />}
                        {cmpOf && <TipRow label="Chênh lệch" value={`${g.ok + g.over - cmpOf(g.key) > 0 ? '+' : ''}${fmt(g.ok + g.over - cmpOf(g.key))}`} />}
                        {can && <div className="mt-1 text-[11px] text-[#1f5fa8]">Bấm để xem chi tiết {LEVEL_TEXT[level]} này</div>}
                      </>,
                    )
                  }
                  onClick={can ? () => drill(g.key) : undefined}
                  data-testid="rec-chart-group"
                >
                  <span className="min-w-0 text-[12px] leading-tight">
                    <span className={`block truncate ${g.key ? 'font-semibold text-slate-700' : 'text-slate-500'}`}>{g.label}</span>
                    {g.sub && <span className="block truncate text-[11px] text-slate-400">{g.sub}</span>}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="flex h-3.5 gap-[2px] shrink-0" style={{ width: barW(g.ok + g.over, gMax) }}>
                        {g.ok > 0 && <span className={`h-full ${g.over > 0 ? '' : 'rounded-r-[4px]'}`} style={{ width: pct(g.ok, g.ok + g.over), background: C.ok }} />}
                        {g.over > 0 && <span className="h-full rounded-r-[4px]" style={{ width: pct(g.over, g.ok + g.over), background: C.over }} />}
                      </span>
                      <span className="text-[11.5px] text-slate-700 tabular-nums whitespace-nowrap">{short(g.ok + g.over)}</span>
                    </span>
                    {cmpOf && (
                      <span className="flex items-center gap-2 min-w-0 mt-0.5">
                        <span className="h-1.5 rounded-r-[3px] shrink-0" style={{ width: barW(cmpOf(g.key), gMax), background: GRAY }} />
                        <span className="text-[10.5px] text-slate-500 tabular-nums whitespace-nowrap">
                          {short(cmpOf(g.key))} · <DeltaInline d={g.ok + g.over - cmpOf(g.key)} />
                        </span>
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          {canDrill && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
              <MousePointerClick size={12} /> Bấm vào một thanh để lọc xuống {LEVEL_TEXT[level]} đó (bộ lọc của biểu đồ này đổi theo).
            </div>
          )}
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

// 6. Tuổi nợ theo hạn gốc
const AgingChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-aging');
  const today = f.asOf;
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
  const open = useMemo(() => openOf(f.items), [f.items]);
  const BUCKETS = useMemo(
    () => [
      { label: 'Chưa đến hạn', test: (d: number) => d <= 0, color: C.ok },
      { label: 'Quá hạn 1–30 ngày', test: (d: number) => d >= 1 && d <= 30, color: C.over },
      { label: 'Quá hạn 31–60 ngày', test: (d: number) => d >= 31 && d <= 60, color: C.over },
      { label: 'Quá hạn 61–90 ngày', test: (d: number) => d >= 61 && d <= 90, color: C.over },
      { label: 'Quá hạn trên 90 ngày', test: (d: number) => d > 90, color: C.over },
    ],
    [],
  );
  const cmpOpen = useMemo(() => (f.cmpItems ? openOf(f.cmpItems) : null), [f.cmpItems]);
  const aging = useMemo(
    () =>
      BUCKETS.map((b) => {
        const xs = open.filter((r) => b.test(lateOf(r, today)));
        const cs = cmpOpen ? cmpOpen.filter((r) => b.test(lateOf(r, f.cmp))) : [];
        return { ...b, amount: sumRem(xs), n: xs.length, cmp: sumRem(cs), cmpN: cs.length };
      }),
    [open, today, cmpOpen, f.cmp, BUCKETS],
  );
  const cmpOn = !!cmpOpen;
  const cmpTot = cmpOpen ? sumRem(cmpOpen) : 0;
  const tot = sumRem(open);
  const aMax = Math.max(0, ...aging.map((a) => Math.max(a.amount, cmpOn ? a.cmp : 0)));
  const share = (v: number) => `${tot ? Math.round((v / tot) * 1000) / 10 : 0}%`;
  return (
    <Panel title="Tuổi nợ theo hạn gốc" icon={Hourglass} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <Legend items={legendOkOver} />
        <span className="text-[11.5px] text-slate-500">
          {f.scopeText} · {open.length} khoản còn phải thu
        </span>
      </div>
      {cmpOn && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11.5px] text-slate-500">
          <Legend items={[{ color: GRAY, label: `Thanh mảnh: ${f.cmpLabel}` }]} />
          <span>
            {fmt(cmpTot)} · {cmpOpen!.length} khoản · chênh lệch <DeltaInline d={tot - cmpTot} full />
          </span>
        </div>
      )}
      {!open.length ? (
        <Empty text="Không còn công nợ phải thu trong phạm vi này" />
      ) : view === 'table' ? (
        <DataTable
          head={['Nhóm tuổi nợ', 'Số khoản', 'Số dư phải thu', 'Tỷ trọng', ...(cmpOn ? [f.cmpLabel, 'Chênh lệch'] : [])]}
          rows={aging.map((a) => [a.label, String(a.n), a.amount, share(a.amount), ...(cmpOn ? [a.cmp, a.amount - a.cmp] : [])])}
          total={['Tổng', String(open.length), tot, '100%', ...(cmpOn ? [cmpTot, tot - cmpTot] : [])]}
        />
      ) : (
        <div ref={tip.ref} className="relative" onMouseLeave={tip.hide}>
          <div className="space-y-0.5">
            {aging.map((a) => (
              <div
                key={a.label}
                className="grid grid-cols-[128px_minmax(0,1fr)] items-center gap-2 py-1.5 px-1 rounded-[3px] hover:bg-slate-50"
                onMouseMove={(e) =>
                  tip.show(
                    e,
                    <>
                      <div className="font-semibold text-slate-800 mb-1">{a.label}</div>
                      <TipRow color={a.color} label={`Số dư (${a.n} khoản)`} value={fmt(a.amount)} />
                      <TipRow label="Tỷ trọng trên tổng số dư" value={share(a.amount)} />
                      {cmpOn && <TipRow color={GRAY} label={`${f.cmpLabel} (${a.cmpN} khoản)`} value={fmt(a.cmp)} />}
                      {cmpOn && <TipRow label="Chênh lệch" value={`${a.amount - a.cmp > 0 ? '+' : ''}${fmt(a.amount - a.cmp)}`} strong />}
                    </>,
                  )
                }
                data-testid="rec-chart-aging"
              >
                <span className="text-[12px] text-slate-700 truncate">{a.label}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 min-w-0">
                    {a.amount > 0 && <span className="h-3.5 rounded-r-[4px] shrink-0" style={{ width: barW(a.amount, aMax), background: a.color }} />}
                    <span className="text-[11.5px] text-slate-700 tabular-nums whitespace-nowrap">
                      {a.amount > 0 ? short(a.amount) : '—'}
                      {a.n > 0 && <span className="text-slate-400"> · {a.n} khoản</span>}
                    </span>
                  </span>
                  {cmpOn && (a.cmp > 0 || a.amount > 0) && (
                    <span className="flex items-center gap-2 min-w-0 mt-0.5">
                      {a.cmp > 0 && <span className="h-1.5 rounded-r-[3px] shrink-0" style={{ width: barW(a.cmp, aMax), background: GRAY }} />}
                      <span className="text-[10.5px] text-slate-500 tabular-nums whitespace-nowrap">
                        {a.cmp > 0 ? short(a.cmp) : '0'} · <DeltaInline d={a.amount - a.cmp} />
                      </span>
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">Số ngày quá hạn tính theo Hạn TT theo quy định (đã đổi hạn thì lấy hạn mới nhất), giống ô "Quá hạn theo hạn gốc".</div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

// 7. Đến hạn / đã thu theo tháng — 6 tháng trước → tháng của ngày chốt → 5 tháng tới (không có ô So với: biểu đồ đã thể hiện diễn biến theo thời gian)
const MonthlyChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-month', true);
  const today = f.asOf;
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
  const months = useMemo(() => {
    const cur = today.slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => {
      const ym = addMonths(cur, i - 6);
      const due = f.items.filter((r) => r.dueDate.slice(0, 7) === ym);
      return {
        ym,
        cur: ym === cur,
        due: due.reduce((s0, r) => s0 + totalOf(r), 0),
        dueLeft: sumRem(due),
        nDue: due.length,
        paid: f.items.reduce((s0, r) => s0 + r.payments.filter((p) => p.date.slice(0, 7) === ym).reduce((t, p) => t + creditOf(p), 0), 0),
      };
    });
  }, [f.items, today]);
  const mMax = niceMax(Math.max(0, ...months.flatMap((m) => [m.due, m.paid])));
  const ticks = [0, 1, 2, 3, 4, 5].map((i) => (mMax * i) / 5);
  return (
    <Panel className="lg:col-span-2" title="Đến hạn thanh toán và đã thu theo tháng" icon={CalendarRange} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <Legend
          items={[
            { color: C.ok, label: 'Đến hạn thanh toán (tổng cộng gồm thuế, theo hạn đang áp dụng)' },
            { color: C.paid, label: 'Đã thu (theo ngày thu)' },
          ]}
        />
        <span className="text-[11.5px] text-slate-500">
          {my(months[0].ym)} – {my(months[months.length - 1].ym)} · {f.scopeText}
        </span>
      </div>
      {view === 'table' ? (
        <DataTable
          head={['Tháng', 'Số khoản đến hạn', 'Đến hạn thanh toán', 'Còn phải thu của khoản đến hạn', 'Đã thu']}
          rows={months.map((m) => [`${my(m.ym)}${m.cur ? ' (tháng này)' : ''}`, String(m.nDue), m.due, m.dueLeft, m.paid])}
          total={[
            'Tổng',
            String(months.reduce((s0, m) => s0 + m.nDue, 0)),
            months.reduce((s0, m) => s0 + m.due, 0),
            months.reduce((s0, m) => s0 + m.dueLeft, 0),
            months.reduce((s0, m) => s0 + m.paid, 0),
          ]}
        />
      ) : (
        <div ref={tip.ref} className="relative" onMouseLeave={tip.hide}>
          <div className="grid grid-cols-[56px_minmax(0,1fr)] pt-3">
            <div className="relative h-[220px]">
              {ticks.map((t) => (
                <span key={t} className="absolute right-2 translate-y-1/2 text-[10.5px] text-slate-400 tabular-nums" style={{ bottom: pct(t, mMax) }}>
                  {t ? short(t) : '0'}
                </span>
              ))}
            </div>
            <div className="relative h-[220px] border-b border-slate-300">
              {ticks.slice(1).map((t) => (
                <span key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: pct(t, mMax) }} />
              ))}
              <div className="absolute inset-0 grid grid-cols-12">
                {months.map((m) => (
                  <div
                    key={m.ym}
                    className={`relative flex items-end justify-center gap-[2px] h-full ${m.cur ? 'bg-[#eef4fb]' : 'hover:bg-slate-50'}`}
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">
                            Tháng {my(m.ym)}
                            {m.cur ? ' (tháng này)' : ''}
                          </div>
                          <TipRow color={C.ok} label={`Đến hạn (${m.nDue} khoản)`} value={fmt(m.due)} />
                          <TipRow label="– trong đó còn phải thu" value={fmt(m.dueLeft)} />
                          <TipRow color={C.paid} label="Đã thu" value={fmt(m.paid)} />
                        </>,
                      )
                    }
                    data-testid="rec-chart-month"
                  >
                    <span className="w-[14px] max-w-[30%] rounded-t-[4px]" style={{ height: pct(m.due, mMax), background: C.ok }} />
                    <span className="w-[14px] max-w-[30%] rounded-t-[4px]" style={{ height: pct(m.paid, mMax), background: C.paid }} />
                  </div>
                ))}
              </div>
            </div>
            <span />
            <div className="grid grid-cols-12 pt-1">
              {months.map((m) => (
                <span key={m.ym} className={`text-center text-[11px] tabular-nums ${m.cur ? 'font-bold text-[#1f5fa8]' : 'text-slate-500'}`}>
                  {m.ym.slice(5, 7)}/{m.ym.slice(2, 4)}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
            <BarChart3 size={12} /> Rê chuột vào từng tháng để xem số tiền; ô nền xanh nhạt là tháng hiện tại.
          </div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

/** Tab Biểu đồ: all = công nợ người xem được thấy; mỗi biểu đồ tự lọc theo Khối / Dự án / Năm của nó. */
export const ReceivableCharts: React.FC<{ items: Receivable[]; custOf: CustOf }> = ({ items, custOf }) => (
  <div className="space-y-3" data-testid="rec-charts">
    <div className="grid gap-3 lg:grid-cols-2">
      <TotalPieChart all={items} />
      <OverDivChart all={items} />
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <Next7Chart all={items} />
      <TodayDivChart all={items} />
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <TopCustomerChart all={items} custOf={custOf} />
      <ReschedDivChart all={items} />
      <ForecastDueChart all={items} />
    </div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <GroupChart all={items} />
      <AgingChart all={items} />
      <MonthlyChart all={items} />
    </div>
  </div>
);

// Dùng chung cho tab So sánh
export { C as CHART_COLORS, fmt as fmtMoney, niceMax, pct, Legend, Empty, DataTable, useTip, TipRow, DIV_ORDER, NO_DIV, addDaysIso, divRank, sumRem, openOf, isOver };
