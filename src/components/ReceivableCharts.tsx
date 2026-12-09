/**
 * Công nợ phải thu › tab Biểu đồ — 3 biểu đồ tính theo phạm vi Khối / Mã KH / Mã dự án đang chọn:
 *  1. Số dư phải thu theo Khối → Khách hàng → Dự án → Hóa đơn (chia Chưa quá hạn / Quá hạn theo hạn gốc; bấm thanh để lọc xuống cấp dưới).
 *  2. Tuổi nợ theo hạn gốc (Chưa đến hạn, quá hạn 1–30, 31–60, 61–90, trên 90 ngày).
 *  3. Đến hạn thanh toán và Đã thu theo tháng (6 tháng trước → 5 tháng tới).
 * Biểu đồ vẽ bằng HTML/CSS (không thêm thư viện); mỗi biểu đồ có chế độ xem dạng bảng.
 */
import React, { useMemo, useRef, useState } from 'react';
import { AlarmClockOff, BarChart3, CalendarCheck, CalendarClock, CalendarRange, Hourglass, Layers, MousePointerClick, PieChart } from 'lucide-react';
import { Panel, Segmented, erp } from './erp/Erp';
import { Receivable, creditOf, daysBetween, originalDueOf, remainingOf, todayIso, totalOf } from '../business/ReceivableContext';

// Màu theo vai trò (bảng màu phân loại đã kiểm tra độ phân biệt cho người mù màu): xanh = chưa quá hạn / đến hạn, cam = quá hạn, xanh ngọc = đã thu
const C = { ok: '#257de0', over: '#f47230', paid: '#00b894', week: '#1f4e79', today: '#0f766e', overDiv: '#9f2a40', missing: '#9ca3af' };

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
type VBar = { key: string; label: string; tipTitle: string; value: number; n: number; strong?: boolean };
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
}> = ({ title, icon, color, bars, head, note, testId, empty }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>{note}</span>
        <span>
          Tổng <b className="text-slate-700">{fmt(total)}</b> · {nTotal} khoản
        </span>
      </div>
      {view === 'table' ? (
        <DataTable head={[head, 'Số khoản', 'Số tiền còn phải thu (VNĐ)']} rows={bars.map((b) => [b.tipTitle, String(b.n), b.value])} total={['Tổng', String(nTotal), total]} />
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
                    className="relative flex items-end justify-center h-full hover:bg-slate-50"
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{b.tipTitle}</div>
                          <TipRow color={color} label={`Còn phải thu (${b.n} khoản)`} value={fmt(b.value)} />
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
                <span key={b.key} className={`text-center text-[11px] leading-tight px-0.5 ${b.strong ? 'font-bold text-[#1f5fa8]' : 'text-slate-600'}`}>
                  {b.label}
                </span>
              ))}
            </div>
          </div>
          {!nTotal && <div className="absolute inset-x-0 top-1/3 text-center text-[12px] text-slate-400 pointer-events-none">{empty}</div>}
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
const PiePanel: React.FC<{ title: string; slices: Slice[]; note: string }> = ({ title, slices, note }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip();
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
        <div ref={tip.ref} className="relative flex flex-wrap items-center justify-center gap-x-10 gap-y-3 h-[262px]" onMouseLeave={tip.hide} data-testid="rec-chart-pie">
          <svg viewBox="0 0 220 220" className="w-[220px] h-[220px] shrink-0" role="img" aria-label={title}>
            {arcs.length === 1 ? (
              <circle cx="110" cy="110" r="104" fill={arcs[0].color} onMouseMove={(e) => tip.show(e, tipBody(arcs[0]))} />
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
                  data-testid="rec-chart-pie-slice"
                />
              ))
            )}
          </svg>
          <div className="space-y-2 text-[12px]">
            {slices.map((x) => (
              <div key={x.key} className="grid grid-cols-[12px_auto] gap-x-2 items-start" onMouseMove={(e) => tip.show(e, tipBody(x))}>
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
const DOW = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const addDaysIso = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};

// ---------- Dữ liệu ----------
export type Level = 'div' | 'cust' | 'proj' | 'inv';
const LEVEL_TEXT: Record<Level, string> = { div: 'khối', cust: 'khách hàng', proj: 'dự án', inv: 'hóa đơn' };

interface Props {
  /** Công nợ trong phạm vi đang chọn. */
  items: Receivable[];
  /** Cấp nhóm của biểu đồ 1: chưa chọn Khối ⇒ theo khối; đã chọn Khối ⇒ khách hàng; đã chọn KH ⇒ dự án; đã chọn dự án ⇒ hóa đơn. */
  level: Level;
  custOf: (r: Receivable) => { code: string; name: string };
  scopeText: string;
  /** Bấm một thanh ⇒ lọc phạm vi xuống cấp đó. */
  onDrill: (level: Level, key: string) => void;
}

export const ReceivableCharts: React.FC<Props> = ({ items, level, custOf, scopeText, onDrill }) => {
  const today = todayIso();
  const open = useMemo(() => items.filter((r) => remainingOf(r) > 0), [items]);
  const lateOf = (r: Receivable) => daysBetween(originalDueOf(r), today);

  // 1. Số dư theo nhóm
  const groups = useMemo(() => {
    const keyOf = (r: Receivable): { key: string; label: string; sub: string } =>
      level === 'div'
        ? { key: r.division, label: r.division || '(Chưa có khối)', sub: '' }
        : level === 'cust'
          ? { key: custOf(r).code, label: custOf(r).code, sub: custOf(r).name }
          : level === 'proj'
            ? { key: r.projectCode, label: r.projectCode, sub: r.projectName }
            : { key: r.id, label: r.invoiceNo ? `HĐ ${r.invoiceNo}` : r.forecast ? 'Dự thu' : 'Chưa có số HĐ', sub: r.content };
    const m = new Map<string, { key: string; label: string; sub: string; ok: number; over: number; n: number; nOver: number }>();
    open.forEach((r) => {
      const k = keyOf(r);
      const g = m.get(k.key) || { ...k, ok: 0, over: 0, n: 0, nOver: 0 };
      const rem = remainingOf(r);
      if (lateOf(r) > 0) {
        g.over += rem;
        g.nOver++;
      } else g.ok += rem;
      g.n++;
      m.set(k.key, g);
    });
    const all = [...m.values()].sort((a, b) => b.ok + b.over - (a.ok + a.over));
    if (all.length <= 9) return all;
    const rest = all.slice(8);
    const other = rest.reduce((s, g) => ({ ...s, ok: s.ok + g.ok, over: s.over + g.over, n: s.n + g.n, nOver: s.nOver + g.nOver }), {
      key: '',
      label: `Khác (${rest.length} ${LEVEL_TEXT[level]})`,
      sub: '',
      ok: 0,
      over: 0,
      n: 0,
      nOver: 0,
    });
    return [...all.slice(0, 8), other];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, level, custOf, today]);

  // 2. Tuổi nợ theo hạn gốc
  const aging = useMemo(() => {
    const B = [
      { label: 'Chưa đến hạn', test: (d: number) => d <= 0, color: C.ok },
      { label: 'Quá hạn 1–30 ngày', test: (d: number) => d >= 1 && d <= 30, color: C.over },
      { label: 'Quá hạn 31–60 ngày', test: (d: number) => d >= 31 && d <= 60, color: C.over },
      { label: 'Quá hạn 61–90 ngày', test: (d: number) => d >= 61 && d <= 90, color: C.over },
      { label: 'Quá hạn trên 90 ngày', test: (d: number) => d > 90, color: C.over },
    ];
    return B.map((b) => {
      const xs = open.filter((r) => b.test(lateOf(r)));
      return { ...b, amount: xs.reduce((s, r) => s + remainingOf(r), 0), n: xs.length };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today]);

  // 3. Đến hạn / đã thu theo tháng: 6 tháng trước → tháng này → 5 tháng tới
  const months = useMemo(() => {
    const cur = today.slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => {
      const ym = addMonths(cur, i - 6);
      const due = items.filter((r) => r.dueDate.slice(0, 7) === ym);
      return {
        ym,
        cur: ym === cur,
        due: due.reduce((s, r) => s + totalOf(r), 0),
        dueLeft: due.reduce((s, r) => s + remainingOf(r), 0),
        nDue: due.length,
        paid: items.reduce((s, r) => s + r.payments.filter((p) => p.date.slice(0, 7) === ym).reduce((t, p) => t + creditOf(p), 0), 0),
      };
    });
  }, [items, today]);

  // 4. Đến hạn trong 7 ngày tới: từng ngày từ ngày mai đến hôm nay + 7 (hôm nay xem ở biểu đồ bên cạnh) — số tiền còn phải thu theo hạn TT đang áp dụng
  const next7: VBar[] = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = addDaysIso(today, i + 1);
        const xs = open.filter((r) => r.dueDate === d);
        const dow = DOW[new Date(`${d}T00:00:00Z`).getUTCDay()];
        return {
          key: d,
          label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
          tipTitle: `${dow}, ${d.split('-').reverse().join('/')}`,
          value: xs.reduce((s0, r) => s0 + remainingOf(r), 0),
          n: xs.length,
        };
      }),
    [open, today],
  );
  /** Cột theo khối: Toàn công ty ⇒ đủ các khối (kể cả 0) + "Chưa gán khối"; đã lọc ⇒ chỉ các khối trong phạm vi. */
  const divBars = (pick: (r: Receivable) => boolean): VBar[] => {
    const present = [...new Set(items.map((r) => r.division || NO_DIV))];
    const others = present.filter((d) => d !== NO_DIV && !DIV_ORDER.includes(d)).sort((x, y) => x.localeCompare(y, 'vi', { numeric: true }));
    const divs = level === 'div' ? [...DIV_ORDER, ...others, NO_DIV] : [...DIV_ORDER.filter((d) => present.includes(d)), ...others, ...(present.includes(NO_DIV) ? [NO_DIV] : [])];
    return divs.map((d) => {
      const xs = open.filter((r) => pick(r) && (r.division || NO_DIV) === d);
      return { key: d, label: d, tipTitle: d === NO_DIV ? d : `Khối ${d}`, value: xs.reduce((s0, r) => s0 + remainingOf(r), 0), n: xs.length };
    });
  };
  // 5. Đến hạn hôm nay theo khối
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayByDiv = useMemo(() => divBars((r) => r.dueDate === today), [items, open, level, today]);
  // 6. Quá hạn theo hạn gốc theo khối (giống ô thông số "Quá hạn theo hạn gốc")
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const overByDiv = useMemo(() => divBars((r) => !!originalDueOf(r) && lateOf(r) > 0), [items, open, level, today]);
  // 7. Tổng số dư phải thu: Đã quá hạn / Chưa quá hạn / Thiếu hạn gốc (công nợ không có hạn thanh toán)
  const pie: Slice[] = useMemo(() => {
    const miss = open.filter((r) => !originalDueOf(r));
    const over = open.filter((r) => !!originalDueOf(r) && lateOf(r) > 0);
    const ok = open.filter((r) => !!originalDueOf(r) && lateOf(r) <= 0);
    const sl = (key: string, label: string, xs: Receivable[], color: string): Slice => ({ key, label, color, n: xs.length, value: xs.reduce((s0, r) => s0 + remainingOf(r), 0) });
    return [sl('over', 'Đã quá hạn', over, C.over), sl('ok', 'Chưa quá hạn', ok, C.ok), sl('miss', 'Thiếu hạn gốc', miss, C.missing)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today]);

  const [v1, setV1] = useState<View>('chart');
  const [v2, setV2] = useState<View>('chart');
  const [v3, setV3] = useState<View>('chart');
  const t1 = useTip();
  const t2 = useTip();
  const t3 = useTip();

  const gMax = Math.max(0, ...groups.map((g) => g.ok + g.over));
  const aMax = Math.max(0, ...aging.map((a) => a.amount));
  const mMax = niceMax(Math.max(0, ...months.flatMap((m) => [m.due, m.paid])));
  const ticks = [0, 1, 2, 3, 4, 5].map((i) => (mMax * i) / 5);
  const totOk = groups.reduce((s, g) => s + g.ok, 0);
  const totOver = groups.reduce((s, g) => s + g.over, 0);
  const canDrill = level !== 'inv';
  const legendOkOver = [
    { color: C.ok, label: 'Chưa quá hạn' },
    { color: C.over, label: 'Quá hạn theo hạn gốc' },
  ];

  return (
    <div className="space-y-3" data-testid="rec-charts">
      {/* 6–7. Tổng số dư phải thu / Quá hạn theo hạn gốc */}
      <div className="grid gap-3 lg:grid-cols-2">
        <PiePanel title="Tổng số dư phải thu (tỷ đồng)" slices={pie} note={`${scopeText} · gồm thuế`} />
        <VBarPanel
          title="Quá hạn theo hạn gốc (tỷ đồng)"
          icon={AlarmClockOff}
          color={C.overDiv}
          bars={overByDiv}
          head="Khối"
          note="Còn phải thu, hạn thanh toán gốc đã qua · theo khối"
          testId="rec-chart-overdiv"
          empty="Không có công nợ quá hạn theo hạn gốc"
        />
      </div>
      {/* 4–5. Đến hạn 7 ngày tới / Đến hạn hôm nay */}
      <div className="grid gap-3 lg:grid-cols-2">
        <VBarPanel
          title="Đến hạn trong 7 ngày tới (tỷ đồng)"
          icon={CalendarClock}
          color={C.week}
          bars={next7}
          head="Ngày đến hạn"
          note={`Từ ${next7[0].label} đến ${next7[6].label} · ${scopeText}`}
          testId="rec-chart-next7"
          empty="Không có công nợ đến hạn trong 7 ngày tới"
        />
        <VBarPanel
          title="Đến hạn hôm nay (tỷ đồng)"
          icon={CalendarCheck}
          color={C.today}
          bars={todayByDiv}
          head="Khối"
          note={`Hạn TT ${today.split('-').reverse().join('/')} · theo khối`}
          testId="rec-chart-today"
          empty="Không có công nợ đến hạn hôm nay"
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* 1. Số dư phải thu theo nhóm */}
        <Panel title={`Số dư phải thu theo ${LEVEL_TEXT[level]}`} icon={Layers} actions={<ViewSwitch value={v1} onChange={setV1} />}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <Legend items={legendOkOver} />
            <span className="text-[11.5px] text-slate-500">
              {scopeText} · tổng <b className="text-slate-700">{fmt(totOk + totOver)}</b>
            </span>
          </div>
          {!groups.length ? (
            <Empty text="Không còn công nợ phải thu trong phạm vi này" />
          ) : v1 === 'table' ? (
            <DataTable
              head={[LEVEL_TEXT[level][0].toUpperCase() + LEVEL_TEXT[level].slice(1), 'Số khoản', 'Chưa quá hạn', 'Quá hạn theo hạn gốc', 'Tổng số dư']}
              rows={groups.map((g) => [g.sub ? `${g.label} — ${g.sub}` : g.label, String(g.n), g.ok, g.over, g.ok + g.over])}
              total={['Tổng', String(groups.reduce((s, g) => s + g.n, 0)), totOk, totOver, totOk + totOver]}
            />
          ) : (
            <div ref={t1.ref} className="relative" onMouseLeave={t1.hide}>
              <div className="space-y-0.5">
                {groups.map((g) => {
                  const drill = canDrill && !!g.key;
                  return (
                    <div
                      key={g.key || 'other'}
                      className={`grid grid-cols-[150px_minmax(0,1fr)] items-center gap-2 py-1 px-1 rounded-[3px] ${drill ? 'cursor-pointer hover:bg-[#eaf2fc]' : 'hover:bg-slate-50'}`}
                      onMouseMove={(e) =>
                        t1.show(
                          e,
                          <>
                            <div className="font-semibold text-slate-800 mb-1">{g.label}</div>
                            {g.sub && <div className="text-slate-500 mb-1 max-w-[260px] truncate">{g.sub}</div>}
                            <TipRow color={C.ok} label="Chưa quá hạn" value={fmt(g.ok)} />
                            <TipRow color={C.over} label={`Quá hạn (${g.nOver} khoản)`} value={fmt(g.over)} />
                            <TipRow label={`Tổng số dư (${g.n} khoản)`} value={fmt(g.ok + g.over)} strong />
                            {drill && <div className="mt-1 text-[11px] text-[#1f5fa8]">Bấm để xem chi tiết {LEVEL_TEXT[level]} này</div>}
                          </>,
                        )
                      }
                      onClick={drill ? () => (t1.hide(), onDrill(level, g.key)) : undefined}
                      data-testid="rec-chart-group"
                    >
                      <span className="min-w-0 text-[12px] leading-tight">
                        <span className={`block truncate ${g.key ? 'font-semibold text-slate-700' : 'text-slate-500'}`}>{g.label}</span>
                        {g.sub && <span className="block truncate text-[11px] text-slate-400">{g.sub}</span>}
                      </span>
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="flex h-3.5 gap-[2px] shrink-0" style={{ width: barW(g.ok + g.over, gMax) }}>
                          {g.ok > 0 && <span className={`h-full ${g.over > 0 ? '' : 'rounded-r-[4px]'}`} style={{ width: pct(g.ok, g.ok + g.over), background: C.ok }} />}
                          {g.over > 0 && <span className="h-full rounded-r-[4px]" style={{ width: pct(g.over, g.ok + g.over), background: C.over }} />}
                        </span>
                        <span className="text-[11.5px] text-slate-700 tabular-nums whitespace-nowrap">{short(g.ok + g.over)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              {canDrill && (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <MousePointerClick size={12} /> Bấm vào một thanh để lọc xuống {LEVEL_TEXT[level]} đó (bộ lọc phía trên đổi theo).
                </div>
              )}
              {t1.node}
            </div>
          )}
        </Panel>

        {/* 2. Tuổi nợ */}
        <Panel title="Tuổi nợ theo hạn gốc" icon={Hourglass} actions={<ViewSwitch value={v2} onChange={setV2} />}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <Legend items={legendOkOver} />
            <span className="text-[11.5px] text-slate-500">{open.length} khoản còn phải thu</span>
          </div>
          {!open.length ? (
            <Empty text="Không còn công nợ phải thu trong phạm vi này" />
          ) : v2 === 'table' ? (
            <DataTable
              head={['Nhóm tuổi nợ', 'Số khoản', 'Số dư phải thu', 'Tỷ trọng']}
              rows={aging.map((a) => [a.label, String(a.n), a.amount, `${totOk + totOver ? Math.round((a.amount / (totOk + totOver)) * 1000) / 10 : 0}%`])}
              total={['Tổng', String(open.length), totOk + totOver, '100%']}
            />
          ) : (
            <div ref={t2.ref} className="relative" onMouseLeave={t2.hide}>
              <div className="space-y-0.5">
                {aging.map((a) => (
                  <div
                    key={a.label}
                    className="grid grid-cols-[128px_minmax(0,1fr)] items-center gap-2 py-1.5 px-1 rounded-[3px] hover:bg-slate-50"
                    onMouseMove={(e) =>
                      t2.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{a.label}</div>
                          <TipRow color={a.color} label={`Số dư (${a.n} khoản)`} value={fmt(a.amount)} />
                          <TipRow label="Tỷ trọng trên tổng số dư" value={`${totOk + totOver ? Math.round((a.amount / (totOk + totOver)) * 1000) / 10 : 0}%`} />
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
              <div className="mt-2 text-[11px] text-slate-500">Số ngày quá hạn tính từ hạn thanh toán gốc (trước mọi lần điều chỉnh lịch), giống ô "Quá hạn theo hạn gốc".</div>
              {t2.node}
            </div>
          )}
        </Panel>

        {/* 3. Theo tháng */}
        <Panel className="lg:col-span-2" title="Đến hạn thanh toán và đã thu theo tháng" icon={CalendarRange} actions={<ViewSwitch value={v3} onChange={setV3} />}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <Legend
              items={[
                { color: C.ok, label: 'Đến hạn thanh toán (tổng cộng gồm thuế, theo hạn đang áp dụng)' },
                { color: C.paid, label: 'Đã thu (theo ngày thu)' },
              ]}
            />
            <span className="text-[11.5px] text-slate-500">
              {my(months[0].ym)} – {my(months[months.length - 1].ym)} · {scopeText}
            </span>
          </div>
          {v3 === 'table' ? (
            <DataTable
              head={['Tháng', 'Số khoản đến hạn', 'Đến hạn thanh toán', 'Còn phải thu của khoản đến hạn', 'Đã thu']}
              rows={months.map((m) => [`${my(m.ym)}${m.cur ? ' (tháng này)' : ''}`, String(m.nDue), m.due, m.dueLeft, m.paid])}
              total={[
                'Tổng',
                String(months.reduce((s, m) => s + m.nDue, 0)),
                months.reduce((s, m) => s + m.due, 0),
                months.reduce((s, m) => s + m.dueLeft, 0),
                months.reduce((s, m) => s + m.paid, 0),
              ]}
            />
          ) : (
            <div ref={t3.ref} className="relative" onMouseLeave={t3.hide}>
              <div className="grid grid-cols-[56px_minmax(0,1fr)] pt-3">
                {/* Trục số tiền */}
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
                          t3.show(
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
              {t3.node}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
