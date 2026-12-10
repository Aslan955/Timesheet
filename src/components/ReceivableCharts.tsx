/**
 * Công nợ phải thu › tab Biểu đồ — 10 biểu đồ, MỖI biểu đồ có bộ lọc riêng: Khối (mặc định Toàn công ty) → Dự án → Ngày chốt.
 *  - Ngày chốt: mặc định hôm nay (số liệu hiện tại); chọn ngày quá khứ ⇒ số liệu chốt lúc 23:00 ngày đó, mọi mốc "hôm nay" tính theo ngày chốt.
 *  - Dữ liệu đầu vào là các công nợ người xem được thấy (theo Phân quyền / "Xem với tư cách").
 * Biểu đồ vẽ bằng HTML/CSS/SVG (không thêm thư viện); mỗi biểu đồ có chế độ xem dạng bảng.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClockOff, BarChart3, FileClock, FolderKanban, Filter, History, Users, CalendarCheck, CalendarClock, CalendarRange, Hourglass, PieChart } from 'lucide-react';
import { Panel, Segmented, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { Receivable, actualPayDate, creditOf, daysBetween, dueChangesOf, isForecastOverdue, remainingOf, todayIso, totalOf, useReceivables } from '../business/ReceivableContext';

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

// ---------- Kích đúp vào biểu đồ ⇒ mở tab Thông số chính lọc đúng các khoản đó ----------
/** Tiêu chí chuyển sang tab Thông số chính: nhãn hiển thị, danh sách công nợ, phạm vi Khối / Dự án của biểu đồ. */
export type ChartPick = { label: string; ids: string[]; div: string; proj: string };
const PickCtx = React.createContext<((p: ChartPick) => void) | null>(null);
/** Hàm gọi khi kích đúp: part = phần được chọn (cột / miếng / dòng), rỗng = cả biểu đồ. */
type OnPick = (part: string, ids: string[], scope?: { div?: string; proj?: string }) => void;
const usePick = (f: { div: string; proj: string; scopeText: string }, criteria: string): OnPick | undefined => {
  const on = React.useContext(PickCtx);
  if (!on) return undefined;
  return (part, ids, scope) => {
    if (!ids.length) return;
    // Đã chọn 1 cột / miếng mà biểu đồ đang ở Toàn công ty ⇒ bỏ chữ "Toàn công ty" khỏi nhãn
    const scopeText = part && !f.div ? f.scopeText.replace(/^Toàn công ty( · )?/, '') : f.scopeText;
    on({ label: [criteria, part, scopeText].filter(Boolean).join(' · '), ids, div: scope?.div ?? f.div, proj: scope?.proj ?? f.proj });
  };
};
const idsOf = (xs: Receivable[]) => xs.map((r) => r.id);

// ---------- Khung chung ----------
type View = 'chart' | 'table';
const ViewSwitch: React.FC<{ value: View; onChange: (v: View) => void }> = ({ value, onChange }) => (
  <span>
    <Segmented
      options={[
        { key: 'chart', label: 'Biểu đồ' },
        { key: 'table', label: 'Bảng' },
      ]}
      value={value}
      onChange={onChange}
    />
  </span>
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
/** dblHint: ghi chú "Kích đúp để xem các khoản này ở tab Thông số chính" ở cuối ô ghi chú. */
const useTip = (dblHint = false) => {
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
      {dblHint && <div className="mt-1.5 pt-1 border-t border-slate-100 text-[10.5px] text-slate-400">Kích đúp để xem các khoản này ở tab Thông số chính</div>}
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
  /** Mã công nợ của cột (kích đúp ⇒ lọc ở tab Thông số chính). */
  ids?: string[];
  /** Cột là 1 khối / 1 dự án ⇒ kích đúp đặt luôn bộ lọc Khối / Mã dự án ở tab Thông số chính. */
  scope?: { div?: string; proj?: string };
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
  onPick?: OnPick;
}> = ({ title, icon, color, bars, head, note, testId, empty, filter, totalLabel = 'Tổng', hint, onPick }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const B = 1e9; // trục tính theo tỷ đồng
  const max = Math.max(0, ...bars.map((b) => b.value)) / B;
  const step = max > 0 ? niceStep(max) : 0.01;
  const top = (Math.floor(max / step + 1e-9) + 1) * step;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const total = bars.reduce((s0, b) => s0 + b.value, 0);
  const nTotal = bars.reduce((s0, b) => s0 + b.n, 0);
  return (
    <Panel title={title} icon={icon} actions={<ViewSwitch value={view} onChange={setView} />}>
      {filter}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>{note}</span>
        <span>
          {totalLabel} <b className="text-slate-700">{fmt(total)}</b> · {nTotal} khoản
        </span>
      </div>
      {!nTotal ? (
        <div className="py-12 text-center" data-testid={`${testId}-empty`}>
          <div className="text-[12.5px] text-slate-500">{empty} trong phạm vi đang lọc.</div>
          {hint && <div className="mt-1.5 text-[12px] text-slate-600">{hint}</div>}
        </div>
      ) : view === 'table' ? (
        <DataTable head={[head, 'Số khoản', 'Số tiền còn phải thu (VNĐ)']} rows={bars.map((b) => [b.tipTitle, String(b.n), b.value])} total={[totalLabel, String(nTotal), total]} />
      ) : (
        <div
          ref={tip.ref}
          className="relative select-none"
          onMouseLeave={tip.hide}
          onDoubleClick={() => (
            tip.hide(),
            onPick?.(
              '',
              bars.flatMap((b) => b.ids || []),
            )
          )}
          data-testid={testId}
        >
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
                    className={`relative flex items-end justify-center h-full hover:bg-slate-50 ${onPick && b.ids?.length ? 'cursor-pointer' : ''}`}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      tip.hide();
                      onPick?.(b.tipTitle, b.ids || [], b.scope);
                    }}
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{b.tipTitle}</div>
                          {b.tipSub && <div className="text-slate-500 mb-1 max-w-[260px]">{b.tipSub}</div>}
                          <TipRow color={color} label={`Còn phải thu (${b.n} khoản)`} value={fmt(b.value)} />
                          {b.tipExtra?.map(([k, v]) => (
                            <TipRow key={k} label={k} value={v} />
                          ))}
                          <TipRow label="Quy đổi" value={`${(b.value / B).toLocaleString('en-US', { maximumFractionDigits: 3 })} tỷ`} />
                        </>,
                      )
                    }
                    data-testid={`${testId}-bar`}
                  >
                    {b.value > 0 && <span className="w-[56%] max-w-[56px] rounded-t-[4px]" style={{ height: pct(b.value / B, top), background: color }} />}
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
type Slice = { key: string; label: string; value: number; n: number; color: string; ids?: string[] };
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z`;
};
const PiePanel: React.FC<{ title: string; slices: Slice[]; note: string; filter: React.ReactNode; onPick?: OnPick }> = ({ title, slices, note, filter, onPick }) => {
  const pickSlice = (e: React.MouseEvent, x: Slice) => {
    e.stopPropagation();
    onPick?.(x.label, x.ids || []);
  };
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const total = slices.reduce((s0, x) => s0 + x.value, 0);
  const nTotal = slices.reduce((s0, x) => s0 + x.n, 0);
  const share = (v: number) => (total ? `${(Math.round((v / total) * 1000) / 10).toLocaleString('en-US')}%` : '0%');
  const B = 1e9;
  let a = 0;
  const arcs = slices
    .filter((x) => x.value > 0)
    .map((x) => {
      const a0 = a;
      a += (x.value / total) * Math.PI * 2;
      return { ...x, a0, a1: a };
    });
  const tipBody = (x: Slice) => (
    <>
      <div className="font-semibold text-slate-800 mb-1">{x.label}</div>
      <TipRow color={x.color} label={`Còn phải thu (${x.n} khoản)`} value={fmt(x.value)} />
      <TipRow label="Quy đổi" value={`${(x.value / B).toLocaleString('en-US', { maximumFractionDigits: 3 })} tỷ`} />
      <TipRow label="Tỷ trọng" value={share(x.value)} />
    </>
  );
  return (
    <Panel title={title} icon={PieChart} actions={<ViewSwitch value={view} onChange={setView} />}>
      {filter}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>{note}</span>
        <span>
          Tổng <b className="text-slate-700">{fmt(total)}</b> · {nTotal} khoản
        </span>
      </div>
      {view === 'table' ? (
        <DataTable
          head={['Nhóm', 'Số khoản', 'Số dư phải thu (VNĐ)', 'Tỷ trọng']}
          rows={slices.map((x) => [x.label, String(x.n), x.value, share(x.value)])}
          total={['Tổng', String(nTotal), total, total ? '100%' : '0%']}
        />
      ) : !total ? (
        <Empty text="Không còn công nợ phải thu trong phạm vi này" />
      ) : (
        <div
          ref={tip.ref}
          className="relative select-none flex flex-wrap items-center justify-center gap-x-10 gap-y-3 h-[262px]"
          onMouseLeave={tip.hide}
          onDoubleClick={() => (
            tip.hide(),
            onPick?.(
              '',
              slices.flatMap((x) => x.ids || []),
            )
          )}
          data-testid="rec-chart-pie"
        >
          <svg viewBox="0 0 220 220" className="w-[220px] h-[220px] shrink-0" role="img" aria-label={title}>
            {arcs.length === 1 ? (
              <circle cx="110" cy="110" r="104" fill={arcs[0].color} onMouseMove={(e) => tip.show(e, tipBody(arcs[0]))} onDoubleClick={(e) => pickSlice(e, arcs[0])} />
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
                  onMouseMove={(e) => tip.show(e, tipBody(x))}
                  onDoubleClick={(e) => pickSlice(e, x)}
                  data-testid="rec-chart-pie-slice"
                />
              ))
            )}
          </svg>
          <div className="space-y-2 text-[12px]">
            {slices.map((x) => (
              <div
                key={x.key}
                className="grid grid-cols-[12px_auto] gap-x-2 items-start cursor-pointer"
                onMouseMove={(e) => tip.show(e, tipBody(x))}
                onDoubleClick={(e) => pickSlice(e, x)}
              >
                <span className="w-2.5 h-2.5 mt-[3px] rounded-[2px]" style={{ background: x.color }} />
                <span>
                  <span className="text-slate-700">{x.label}</span>
                  <span className="block text-[11.5px] text-slate-500 tabular-nums">
                    {short(x.value)} · {share(x.value)} · {x.n} khoản
                  </span>
                </span>
              </div>
            ))}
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
/** Công nợ không gắn dự án (Mã dự án để trống). */
const NO_PROJ = '(Không có mã dự án)';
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
const useChartFilter = (all: Receivable[], id: string) => {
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
  const scopeText = [div ? `Khối ${div}` : 'Toàn công ty', proj && `Dự án ${proj}`, past && `chốt 23:00 ${dmyOf(day)}`].filter(Boolean).join(' · ');
  const active = !!(div || proj || past);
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
      {active && (
        <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setDiv(''), setDay(today))} data-testid={`${id}-f-clear`}>
          Bỏ lọc
        </button>
      )}
    </div>
  );
  return { div, proj, day, past, asOf: day, setDiv, setProj, base, items, scopeText, node };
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
    items.forEach((r) => !m.has(r.projectCode) && m.set(r.projectCode, r.projectName));
    return [...m]
      .map(([code, name]) => {
        const match = (r: Receivable) => r.projectCode === code;
        const xs = open.filter((r) => pick(r) && match(r));
        return {
          key: code || NO_PROJ,
          label: code || NO_PROJ,
          tipTitle: code ? `${code} — ${name}` : NO_PROJ,
          value: sumRem(xs),
          n: xs.length,
          match,
          ids: idsOf(xs),
          scope: code ? { div: fDiv, proj: code } : { div: fDiv },
        };
      })
      .sort((x, y) => y.value - x.value || x.key.localeCompare(y.key, 'vi', { numeric: true }))
      .slice(0, 12);
  }
  const present = [...new Set(items.map((r) => r.division || NO_DIV))];
  const others = present.filter((d) => d !== NO_DIV && !DIV_ORDER.includes(d)).sort((x, y) => x.localeCompare(y, 'vi', { numeric: true }));
  return [...DIV_ORDER, ...others, NO_DIV].map((d) => {
    const match = (r: Receivable) => (r.division || NO_DIV) === d;
    const xs = open.filter((r) => pick(r) && match(r));
    return { key: d, label: d, tipTitle: d === NO_DIV ? d : `Khối ${d}`, value: sumRem(xs), n: xs.length, match, ids: idsOf(xs), scope: d === NO_DIV ? undefined : { div: d } };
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
  const pick = usePick(f, 'Tổng số dư phải thu');
  const today = f.asOf;
  const slices = useMemo(() => {
    const open = openOf(f.items);
    const miss = open.filter((r) => !r.dueDate);
    const over = open.filter((r) => isOver(r, today));
    const ok = open.filter((r) => !!r.dueDate && lateOf(r, today) <= 0);
    const sl = (key: string, label: string, xs: Receivable[], color: string): Slice => ({ key, label, color, n: xs.length, value: sumRem(xs), ids: idsOf(xs) });
    return [sl('over', 'Đã quá hạn', over, C.over), sl('ok', 'Chưa quá hạn', ok, C.ok), sl('miss', 'Thiếu hạn gốc', miss, C.missing)];
  }, [f.items, today]);
  return <PiePanel title="Tổng số dư phải thu (tỷ đồng)" slices={slices} note={`${f.scopeText} · gồm thuế`} filter={f.node} onPick={pick} />;
};

// 2. Quá hạn theo hạn gốc theo khối
const OverDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-overdiv');
  const pick = usePick(f, 'Quá hạn theo hạn gốc');
  const today = f.asOf;
  const bars = useMemo(() => divBars(f.items, f.div, (r) => isOver(r, today)), [f.items, f.div, today]);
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
      onPick={pick}
    />
  );
};

// 3. Đến hạn trong 7 ngày tới: từng ngày từ ngày mai đến hôm nay + 7 (hôm nay xem ở biểu đồ bên cạnh)
const Next7Chart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-next7');
  const pick = usePick(f, 'Đến hạn trong 7 ngày tới');
  const today = f.asOf;
  const bars: VBar[] = useMemo(() => {
    const open = openOf(f.items);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysIso(today, i + 1);
      const xs = open.filter((r) => r.dueDate === d);
      const dow = DOW[new Date(`${d}T00:00:00Z`).getUTCDay()];
      return { key: d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, tipTitle: `${dow}, ${d.split('-').reverse().join('/')}`, value: sumRem(xs), n: xs.length, ids: idsOf(xs) };
    });
  }, [f.items, today]);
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
      onPick={pick}
    />
  );
};

// 4. Đến hạn hôm nay theo khối
const TodayDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-today');
  const pick = usePick(f, 'Đến hạn hôm nay');
  const today = f.asOf;
  const bars = useMemo(() => divBars(f.items, f.div, (r) => r.dueDate === today), [f.items, f.div, today]);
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
      onPick={pick}
    />
  );
};

// 8. Top 10 khách hàng theo số dư phải thu
type CustOf = (r: Receivable) => { code: string; name: string };
const TopCustomerChart: React.FC<ChartProps & { custOf: CustOf }> = ({ all, custOf }) => {
  const f = useChartFilter(all, 'rec-chart-topcust');
  const pick = usePick(f, 'Top 10 khách hàng theo số dư');
  const nCust = useRef(0);
  const bars: VBar[] = useMemo(() => {
    const m = new Map<string, { code: string; name: string; value: number; n: number; projs: Set<string>; ids: string[] }>();
    openOf(f.items).forEach((r) => {
      const c = custOf(r);
      const k = c.code || '(Chưa có mã KH)';
      const g = m.get(k) || { code: k, name: c.name, value: 0, n: 0, projs: new Set<string>(), ids: [] as string[] };
      g.ids.push(r.id);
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
        ids: g.ids,
      }));
  }, [f.items, custOf]);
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
      onPick={pick}
      totalLabel={nCust.current > 10 ? `Tổng 10 / ${nCust.current} KH` : 'Tổng'}
    />
  );
};

// 8b. Top 10 dự án có công nợ phải thu lớn nhất
const TopProjectChart: React.FC<ChartProps & { custOf: CustOf }> = ({ all, custOf }) => {
  const f = useChartFilter(all, 'rec-chart-topproj');
  const pick = usePick(f, 'Top 10 dự án có công nợ lớn nhất');
  const today = f.asOf;
  const nProj = useRef(0);
  const bars: VBar[] = useMemo(() => {
    const m = new Map<string, { code: string; name: string; div: string; cust: string; value: number; n: number; over: number; ids: string[] }>();
    openOf(f.items).forEach((r) => {
      const c = custOf(r);
      const g = m.get(r.projectCode) || {
        code: r.projectCode,
        name: r.projectName,
        div: r.division || NO_DIV,
        cust: c.name || c.code,
        value: 0,
        n: 0,
        over: 0,
        ids: [] as string[],
      };
      g.ids.push(r.id);
      g.value += remainingOf(r);
      g.n++;
      if (isOver(r, today)) g.over += remainingOf(r);
      m.set(r.projectCode, g);
    });
    nProj.current = m.size;
    return [...m.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
      .map((g) => ({
        key: g.code || NO_PROJ,
        label: g.code || NO_PROJ,
        tipTitle: g.code ? `${g.code} — ${g.name}` : NO_PROJ,
        tipSub: [g.div === NO_DIV ? g.div : `Khối ${g.div}`, g.cust].filter(Boolean).join(' · '),
        value: g.value,
        n: g.n,
        tipExtra: [['Trong đó quá hạn', fmt(g.over)]] as [string, string][],
        ids: g.ids,
        scope: { div: g.div === NO_DIV ? '' : g.div, proj: g.code || undefined },
      }));
  }, [f.items, custOf, today]);
  return (
    <VBarPanel
      title="Top 10 dự án có công nợ phải thu lớn nhất (tỷ đồng)"
      icon={FolderKanban}
      color={C.top}
      bars={bars}
      head="Dự án"
      note={`Số dư còn phải thu, gồm thuế · ${f.scopeText}`}
      testId="rec-chart-topproj"
      empty="Không còn công nợ phải thu"
      hint={whereHint(f.base, () => true)}
      filter={f.node}
      onPick={pick}
      totalLabel={nProj.current > 10 ? `Tổng 10 / ${nProj.current} dự án` : 'Tổng'}
    />
  );
};

// 9. Khoản đổi hạn thu từ 3 lần trở lên: cột "Hạn TT theo quy định" bị đổi ≥ 3 lần (Điều chỉnh lịch thanh toán hoặc Sửa thông tin)
const RESCHED_MIN = 3;
const ReschedDivChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-resched');
  const pick = usePick(f, 'Đổi hạn thu từ 3 lần trở lên');
  const bars = useMemo(
    () =>
      divBars(f.items, f.div, (r) => dueChangesOf(r) >= RESCHED_MIN).map((b) => {
        const xs = openOf(f.items).filter((r) => dueChangesOf(r) >= RESCHED_MIN && !!b.match?.(r));
        return { ...b, tipExtra: xs.length ? ([['Số lần đổi hạn nhiều nhất', `${Math.max(...xs.map(dueChangesOf))} lần`]] as [string, string][]) : undefined };
      }),
    [f.items, f.div],
  );
  return (
    <VBarPanel
      title="Khoản đổi hạn thu từ 3 lần trở lên (tỷ đồng)"
      icon={History}
      color={C.overDiv}
      bars={bars}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Hạn TT theo quy định đã đổi ≥ ${RESCHED_MIN} lần · ${f.scopeText}`}
      testId="rec-chart-resched"
      empty={`Không có khoản nào đổi hạn thu từ ${RESCHED_MIN} lần trở lên`}
      hint={whereHint(f.base, (r) => dueChangesOf(r) >= RESCHED_MIN)}
      filter={f.node}
      onPick={pick}
    />
  );
};

// 10. Dự thu đến hạn chưa xuất hóa đơn: công nợ Dự thu, chưa có số hóa đơn, hạn TT đang áp dụng đã qua
const ForecastDueChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-forecast');
  const pick = usePick(f, 'Dự thu đến hạn chưa xuất hóa đơn');
  const today = f.asOf;
  const bars = useMemo(
    () =>
      divBars(f.items, f.div, (r) => isForecastOverdue(r, today)).map((b) => {
        const xs = f.items.filter((r) => isForecastOverdue(r, today) && !!b.match?.(r));
        return { ...b, tipExtra: xs.length ? ([['Quá hạn lâu nhất', `${Math.max(...xs.map((r) => daysBetween(r.dueDate, today)))} ngày`]] as [string, string][]) : undefined };
      }),
    [f.items, f.div, today],
  );
  return (
    <VBarPanel
      title="Dự thu đến hạn chưa xuất hóa đơn (tỷ đồng)"
      icon={FileClock}
      color={C.today}
      bars={bars}
      head={f.div ? 'Dự án' : 'Khối'}
      note={`Dự thu, chưa có số hóa đơn, đã qua hạn TT · ${f.scopeText}`}
      testId="rec-chart-forecast"
      empty="Không có dự thu nào quá hạn mà chưa xuất hóa đơn"
      hint={whereHint(f.base, (r) => isForecastOverdue(r, today))}
      filter={f.node}
      onPick={pick}
    />
  );
};

const legendOkOver = [
  { color: C.ok, label: 'Chưa quá hạn' },
  { color: C.over, label: 'Quá hạn theo hạn gốc' },
];
// 6. Tuổi nợ theo hạn gốc
const AgingChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-aging');
  const pick = usePick(f, 'Tuổi nợ');
  const today = f.asOf;
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const open = useMemo(() => openOf(f.items), [f.items]);
  const aging = useMemo(() => {
    const B = [
      { label: 'Chưa đến hạn', test: (d: number) => d <= 0, color: C.ok },
      { label: 'Quá hạn 1–30 ngày', test: (d: number) => d >= 1 && d <= 30, color: C.over },
      { label: 'Quá hạn 31–60 ngày', test: (d: number) => d >= 31 && d <= 60, color: C.over },
      { label: 'Quá hạn 61–90 ngày', test: (d: number) => d >= 61 && d <= 90, color: C.over },
      { label: 'Quá hạn trên 90 ngày', test: (d: number) => d > 90, color: C.over },
    ];
    return B.map((b) => {
      const xs = open.filter((r) => b.test(lateOf(r, today)));
      return { ...b, amount: sumRem(xs), n: xs.length, ids: idsOf(xs) };
    });
  }, [open, today]);
  const tot = sumRem(open);
  const aMax = Math.max(0, ...aging.map((a) => a.amount));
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
      {!open.length ? (
        <Empty text="Không còn công nợ phải thu trong phạm vi này" />
      ) : view === 'table' ? (
        <DataTable
          head={['Nhóm tuổi nợ', 'Số khoản', 'Số dư phải thu', 'Tỷ trọng']}
          rows={aging.map((a) => [a.label, String(a.n), a.amount, share(a.amount)])}
          total={['Tổng', String(open.length), tot, '100%']}
        />
      ) : (
        <div ref={tip.ref} className="relative select-none" onMouseLeave={tip.hide} onDoubleClick={() => (tip.hide(), pick?.('', idsOf(open)))}>
          <div className="space-y-0.5">
            {aging.map((a) => (
              <div
                key={a.label}
                className={`grid grid-cols-[128px_minmax(0,1fr)] items-center gap-2 py-1.5 px-1 rounded-[3px] hover:bg-slate-50 ${a.n ? 'cursor-pointer' : ''}`}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  tip.hide();
                  pick?.(a.label, a.ids);
                }}
                onMouseMove={(e) =>
                  tip.show(
                    e,
                    <>
                      <div className="font-semibold text-slate-800 mb-1">{a.label}</div>
                      <TipRow color={a.color} label={`Số dư (${a.n} khoản)`} value={fmt(a.amount)} />
                      <TipRow label="Tỷ trọng trên tổng số dư" value={share(a.amount)} />
                    </>,
                  )
                }
                data-testid="rec-chart-aging"
              >
                <span className="text-[12px] text-slate-700 truncate">{a.label}</span>
                <span className="flex items-center gap-2 min-w-0">
                  {a.amount > 0 && <span className="h-3.5 rounded-r-[4px] shrink-0" style={{ width: barW(a.amount, aMax), background: a.color }} />}
                  <span className="text-[11.5px] text-slate-700 tabular-nums whitespace-nowrap">
                    {a.amount > 0 ? short(a.amount) : '—'}
                    {a.n > 0 && <span className="text-slate-400"> · {a.n} khoản</span>}
                  </span>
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

// 7. Thu đủ (theo Ngày TT thực tế) và đã thu (theo ngày từng lần thu) theo tháng — 11 tháng trước → tháng của ngày chốt
const MonthlyChart: React.FC<ChartProps> = ({ all }) => {
  const f = useChartFilter(all, 'rec-chart-month');
  const pick = usePick(f, 'Thu đủ theo Ngày TT thực tế');
  const today = f.asOf;
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const months = useMemo(() => {
    const cur = today.slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => {
      const ym = addMonths(cur, i - 11);
      // Cột xanh dương: công nợ đã thu đủ có Ngày TT thực tế (ngày của lần thu làm hết nợ) rơi vào tháng
      const done = f.items.filter((r) => actualPayDate(r).slice(0, 7) === ym);
      return {
        ym,
        cur: ym === cur,
        due: done.reduce((s0, r) => s0 + totalOf(r), 0),
        nDue: done.length,
        nLate: done.filter((r) => r.dueDate && actualPayDate(r) > r.dueDate).length,
        ids: idsOf(done),
        paid: f.items.reduce((s0, r) => s0 + r.payments.filter((p) => p.date.slice(0, 7) === ym).reduce((t, p) => t + creditOf(p), 0), 0),
      };
    });
  }, [f.items, today]);
  const mMax = niceMax(Math.max(0, ...months.flatMap((m) => [m.due, m.paid])));
  const ticks = [0, 1, 2, 3, 4, 5].map((i) => (mMax * i) / 5);
  return (
    <Panel title="Thu đủ theo Ngày TT thực tế và đã thu theo tháng" icon={CalendarRange} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <Legend
          items={[
            { color: C.ok, label: 'Thu đủ trong tháng (tổng cộng gồm thuế, theo Ngày TT thực tế)' },
            { color: C.paid, label: 'Đã thu (theo ngày thu)' },
          ]}
        />
        <span className="text-[11.5px] text-slate-500">
          {my(months[0].ym)} – {my(months[months.length - 1].ym)} · {f.scopeText}
        </span>
      </div>
      {view === 'table' ? (
        <DataTable
          head={['Tháng', 'Số khoản thu đủ', 'Trong đó thu đủ trễ hạn', 'Tổng cộng các khoản thu đủ', 'Đã thu (theo ngày thu)']}
          rows={months.map((m) => [`${my(m.ym)}${m.cur ? ' (tháng chốt)' : ''}`, String(m.nDue), String(m.nLate), m.due, m.paid])}
          total={[
            'Tổng',
            String(months.reduce((s0, m) => s0 + m.nDue, 0)),
            String(months.reduce((s0, m) => s0 + m.nLate, 0)),
            months.reduce((s0, m) => s0 + m.due, 0),
            months.reduce((s0, m) => s0 + m.paid, 0),
          ]}
        />
      ) : (
        <div
          ref={tip.ref}
          className="relative select-none"
          onMouseLeave={tip.hide}
          onDoubleClick={() => (
            tip.hide(),
            pick?.(
              `${my(months[0].ym)} – ${my(months[11].ym)}`,
              months.flatMap((m) => m.ids),
            )
          )}
        >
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
                    className={`relative flex items-end justify-center gap-[2px] h-full ${m.cur ? 'bg-[#eef4fb]' : 'hover:bg-slate-50'} ${m.nDue ? 'cursor-pointer' : ''}`}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      tip.hide();
                      pick?.(`tháng ${my(m.ym)}`, m.ids);
                    }}
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">
                            Tháng {my(m.ym)}
                            {m.cur ? ' (tháng chốt)' : ''}
                          </div>
                          <TipRow color={C.ok} label={`Thu đủ (${m.nDue} khoản)`} value={fmt(m.due)} />
                          <TipRow label="– trong đó thu đủ trễ so với Hạn TT" value={`${m.nLate} khoản`} />
                          <TipRow color={C.paid} label="Đã thu (theo ngày thu)" value={fmt(m.paid)} />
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
            <BarChart3 size={12} /> Ngày TT thực tế = ngày của lần thu làm hết nợ (chỉ khoản đã thu đủ). Đã thu = mọi lần thu (kể cả thu một phần) theo ngày thu. Ô nền xanh nhạt là
            tháng của ngày chốt.
          </div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

/** Tab Biểu đồ: all = công nợ người xem được thấy; mỗi biểu đồ tự lọc theo Khối / Dự án / Năm của nó. */
export const ReceivableCharts: React.FC<{ items: Receivable[]; custOf: CustOf; onPick?: (p: ChartPick) => void }> = ({ items, custOf, onPick }) => (
  <PickCtx.Provider value={onPick || null}>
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
        <TopProjectChart all={items} custOf={custOf} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <AgingChart all={items} />
        <MonthlyChart all={items} />
      </div>
    </div>
  </PickCtx.Provider>
);

// Dùng chung cho tab So sánh
export { C as CHART_COLORS, fmt as fmtMoney, niceMax, pct, Legend, Empty, DataTable, useTip, TipRow, DIV_ORDER, NO_DIV, NO_PROJ, addDaysIso, divRank, sumRem, openOf, isOver };
