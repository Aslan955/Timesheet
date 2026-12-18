/**
 * Công nợ phải trả › tab Dashboard — giống tab Biểu đồ của Công nợ phải thu: cột đứng + biểu đồ tròn,
 * MỖI biểu đồ có bộ lọc riêng Khối → Dự án (mặc định Toàn công ty).
 *  1. Công nợ phải trả: theo khối (tròn) · theo dự án · theo người đề nghị
 *  2. Đến hạn hôm nay: theo khối · theo dự án
 *  3. Đến hạn trong vòng 7 ngày (hôm nay → +7): theo khối · theo dự án
 *  4. Đã lên kế hoạch thanh toán hôm nay: theo khối · theo dự án · theo người đề nghị
 *  5. Đã lên kế hoạch thanh toán trong 7 ngày tới: theo khối · theo dự án · theo người đề nghị
 * Số tiền = VNĐ. Công nợ = Σ còn phải thanh toán; kế hoạch = Σ còn phải chi của lần kế hoạch còn chờ chi (tỷ giá dòng).
 * Vẽ bằng HTML/CSS/SVG; mỗi biểu đồ có chế độ xem dạng bảng; kích đúp vào 1 cột / miếng ⇒ mở tab Thông số chính lọc đúng các khoản đó.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarCheck, CalendarClock, Filter, Hourglass, PieChart, Wallet } from 'lucide-react';
import { Panel, Segmented } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { DataTable, Empty, TipRow, divRank, pct, short, useTip } from './ReceivableCharts';
import { Payable, addDays, openPlansOf, planRemOf, remFxOf, remVndOf, todayIso } from '../business/payableStore';

const NO_DIV = 'Chưa gán khối';
const NO_PROJ = '(Không có mã dự án)';
const NO_REQ = '(Chưa có người đề nghị)';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const COLOR = { rem: '#1f4e79', dueToday: '#9f2a40', due7: '#f47230', planToday: '#0f766e', plan7: '#257de0' };
const PIE_COLORS = ['#1f4e79', '#257de0', '#00b894', '#f47230', '#9f2a40', '#7c5cbf', '#c9a227', '#9ca3af'];

type Dim = 'division' | 'project' | 'requester';
type Metric = 'rem' | 'dueToday' | 'due7' | 'planToday' | 'plan7';
const DIM_HEAD: Record<Dim, string> = { division: 'Khối', project: 'Dự án', requester: 'Người đề nghị' };
const DIM_TITLE: Record<Dim, string> = { division: 'theo từng khối', project: 'theo từng dự án', requester: 'theo từng người đề nghị' };

/** Số còn phải chi (VNĐ) của các lần kế hoạch còn chờ chi có ngày dự kiến trong [from, to]. */
const planSum = (p: Payable, from: string, to: string) =>
  openPlansOf(p)
    .filter((pl) => pl.date >= from && pl.date <= to)
    .reduce((a, pl) => a + Math.round(planRemOf(p, pl) * p.rate), 0);
const valueOf = (p: Payable, m: Metric, today: string): number => {
  const owe = remFxOf(p) > 0;
  switch (m) {
    case 'rem':
      return remVndOf(p);
    case 'dueToday':
      return owe && p.dueDate === today ? remVndOf(p) : 0;
    case 'due7':
      return owe && !!p.dueDate && p.dueDate >= today && p.dueDate <= addDays(today, 7) ? remVndOf(p) : 0;
    case 'planToday':
      return planSum(p, today, today);
    case 'plan7':
      return planSum(p, today, addDays(today, 7));
  }
};
const keyOf = (p: Payable, d: Dim) => (d === 'division' ? p.division || NO_DIV : d === 'project' ? p.projectCode || NO_PROJ : p.requester || NO_REQ);

type Row = { key: string; label: string; tip: string; sub?: string; value: number; n: number; ids: string[] };
const groupBy = (items: Payable[], d: Dim, m: Metric, today: string): Row[] => {
  const map = new Map<string, Row>();
  items.forEach((p) => {
    const v = valueOf(p, m, today);
    if (v <= 0) return;
    const k = keyOf(p, d);
    const g =
      map.get(k) ||
      ({
        key: k,
        label: k,
        tip: d === 'project' && p.projectCode ? `${p.projectCode} — ${p.projectName}` : k,
        sub: d === 'division' ? undefined : p.division ? `Khối ${p.division}` : NO_DIV,
        value: 0,
        n: 0,
        ids: [] as string[],
      } as Row);
    g.value += v;
    g.n += 1;
    g.ids.push(p.id);
    map.set(k, g);
  });
  const rows = [...map.values()];
  return d === 'division' ? rows.sort((a, b) => divRank(a.key) - divRank(b.key) || b.value - a.value) : rows.sort((a, b) => b.value - a.value);
};

type OnPick = (label: string, ids: string[], div?: string) => void;

// ---------- Bộ lọc riêng của từng biểu đồ: Khối → Dự án ----------
const useChartFilter = (all: Payable[], id: string) => {
  const [div, setDivS] = useState('');
  const [proj, setProj] = useState('');
  const divOpts = useMemo(() => [...new Set(all.map((p) => p.division).filter(Boolean))].sort((a, b) => divRank(a) - divRank(b) || a.localeCompare(b, 'vi', { numeric: true })), [all]);
  const projOpts = useMemo(() => {
    const m = new Map<string, string>();
    all.filter((p) => !div || p.division === div).forEach((p) => p.projectCode && !m.has(p.projectCode) && m.set(p.projectCode, p.projectName));
    return [...m].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [all, div]);
  useEffect(() => {
    if (div && !divOpts.includes(div)) (setDivS(''), setProj(''));
    else if (proj && !projOpts.some((x) => x.code === proj)) setProj('');
  }, [div, proj, divOpts, projOpts]);
  const items = useMemo(() => all.filter((p) => (!div || p.division === div) && (!proj || p.projectCode === proj)), [all, div, proj]);
  const scopeText = [div ? `Khối ${div}` : 'Toàn công ty', proj && `Dự án ${proj}`].filter(Boolean).join(' · ');
  const node = (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 -mx-3 -mt-3 mb-2.5 px-3 py-1.5 bg-[#f3f6fa] border-b border-slate-200 text-[12px] text-slate-600" data-testid={`${id}-filter`}>
      <Filter size={12} className="text-[#1f5fa8] shrink-0" />
      <span className="flex items-center gap-1.5">
        Khối
        <SearchSelect
          value={div}
          onChange={(v) => (setDivS(v), setProj(''))}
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
          options={projOpts.map((x) => ({ value: x.code, label: x.code, sub: x.name }))}
          allLabel={`Tất cả dự án (${projOpts.length})`}
          placeholder="Tìm mã / tên dự án…"
          className="w-40"
          menuWidth={300}
          testId={`${id}-f-proj`}
        />
      </span>
      {(div || proj) && (
        <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setDivS(''), setProj(''))}>
          Bỏ lọc
        </button>
      )}
    </div>
  );
  return { items, div, proj, scopeText, node };
};
type Filt = ReturnType<typeof useChartFilter>;

// ---------- Cột đứng ----------
const niceStep = (max: number) => {
  const raw = max / 8;
  const e = 10 ** Math.floor(Math.log10(raw));
  const m = raw / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
};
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

const ColumnPanel: React.FC<{ title: string; icon: React.ElementType; color: string; dim: Dim; rows: Row[]; note: string; f: Filt; onPick: OnPick; testId: string }> = ({ title, icon, color, dim, rows, note, f, onPick, testId }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const total = rows.reduce((a, r) => a + r.value, 0);
  const nKhoan = new Set(rows.flatMap((r) => r.ids)).size;
  // Vẽ đủ mọi cột (đã xếp giảm dần); nhiều cột thì cuộn ngang
  const bars = rows;
  const shownTotal = bars.reduce((a, r) => a + r.value, 0);
  // Đơn vị trục: tỷ đồng khi có cột ≥ 1 tỷ, ngược lại triệu đồng
  const maxV = Math.max(0, ...bars.map((b) => b.value));
  const unit = maxV >= 1e9 ? { v: 1e9, name: 'tỷ đồng', short: 'tỷ' } : { v: 1e6, name: 'triệu đồng', short: 'triệu' };
  const max = maxV / unit.v;
  const step = max > 0 ? niceStep(max) : 0.01;
  const top = (Math.floor(max / step + 1e-9) + 1) * step;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const pickOf = (r: Row) =>
    onPick(`${title} · ${DIM_HEAD[dim]} ${r.label}${dim !== 'division' && f.scopeText !== 'Toàn công ty' ? ` · ${f.scopeText}` : ''}`, r.ids, dim === 'division' ? r.key : f.div);
  return (
    <Panel title={`${title} (${unit.name})`} icon={icon} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>
          {note} · {f.scopeText}
        </span>
        <span className="flex items-center gap-1.5">
          <span>
            {`Tổng ${rows.length} ${dim === 'project' ? 'dự án' : dim === 'requester' ? 'người đề nghị' : 'khối'} · `}
            <b className="text-slate-700">{fmt(shownTotal)}</b> · {nKhoan} khoản
          </span>
        </span>
      </div>
      {!rows.length ? (
        <div className="py-12 text-center text-[12.5px] text-slate-500" data-testid={`${testId}-empty`}>
          Không có số liệu trong phạm vi đang lọc.
        </div>
      ) : view === 'table' ? (
        <DataTable head={[DIM_HEAD[dim], 'Số khoản', 'Số tiền (VNĐ)']} rows={rows.map((r) => [r.tip, String(r.n), r.value])} total={['Tổng', String(nKhoan), total]} />
      ) : (
        <div ref={tip.ref} className="relative select-none" onMouseLeave={tip.hide} data-testid={testId}>
          <div className="overflow-x-auto">
          <div className="grid grid-cols-[44px_minmax(0,1fr)] pt-3" style={{ minWidth: 44 + bars.length * 48 }}>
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
                    className="relative flex items-end justify-center h-full hover:bg-slate-50 cursor-pointer"
                    onDoubleClick={() => (tip.hide(), pickOf(b))}
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{b.tip}</div>
                          {b.sub && <div className="text-slate-500 mb-1">{b.sub}</div>}
                          <TipRow color={color} label={`Số tiền (${b.n} khoản)`} value={fmt(b.value)} />
                          <TipRow label="Quy đổi" value={`${(b.value / unit.v).toLocaleString('en-US', { maximumFractionDigits: 3 })} ${unit.short}`} />
                        </>,
                      )
                    }
                    data-testid={`${testId}-bar`}
                  >
                    {b.value > 0 && <span className="w-[56%] max-w-[56px] rounded-t-[4px]" style={{ height: pct(b.value / unit.v, top), background: color }} />}
                  </div>
                ))}
              </div>
            </div>
            <span />
            <div className="grid pt-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, bars.length)}, minmax(0, 1fr))` }}>
              {bars.map((b) => (
                <span key={b.key} className="text-center text-[11px] leading-tight px-0.5 line-clamp-2 break-words text-slate-600" title={b.tip}>
                  {b.label}
                </span>
              ))}
            </div>
          </div>
          </div>
          {tip.node}
        </div>
      )}
    </Panel>
  );
};

// ---------- Biểu đồ tròn (công nợ theo khối) ----------
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z`;
};
const PiePanel: React.FC<{ title: string; rows: Row[]; note: string; f: Filt; onPick: OnPick; testId: string }> = ({ title, rows, note, f, onPick, testId }) => {
  const [view, setView] = useState<View>('chart');
  const tip = useTip(true);
  const total = rows.reduce((a, r) => a + r.value, 0);
  const nKhoan = new Set(rows.flatMap((r) => r.ids)).size;
  const share = (v: number) => (total ? `${(Math.round((v / total) * 1000) / 10).toLocaleString('en-US')}%` : '0%');
  const slices = rows.map((r, i) => ({ ...r, color: PIE_COLORS[i % PIE_COLORS.length] }));
  type Sl = (typeof slices)[number];
  let a = 0;
  const arcs = slices.map((x) => {
    const a0 = a;
    a += (x.value / (total || 1)) * Math.PI * 2;
    return { ...x, a0, a1: a };
  });
  const nameOf = (x: Sl) => (x.label === NO_DIV ? x.label : `Khối ${x.label}`);
  const tipBody = (x: Sl) => (
    <>
      <div className="font-semibold text-slate-800 mb-1">{nameOf(x)}</div>
      <TipRow color={x.color} label={`Số tiền (${x.n} khoản)`} value={fmt(x.value)} />
      <TipRow label="Tỷ trọng" value={share(x.value)} />
    </>
  );
  const pick = (x: Sl) => (tip.hide(), onPick(`${title} · ${nameOf(x)}`, x.ids, x.key === NO_DIV ? '' : x.key));
  return (
    <Panel title={title} icon={PieChart} actions={<ViewSwitch value={view} onChange={setView} />}>
      {f.node}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[11.5px] text-slate-500">
        <span>
          {note} · {f.scopeText}
        </span>
        <span>
          Tổng <b className="text-slate-700">{fmt(total)}</b> · {nKhoan} khoản
        </span>
      </div>
      {!total ? (
        <Empty text="Không có số liệu trong phạm vi đang lọc" />
      ) : view === 'table' ? (
        <DataTable head={['Khối', 'Số khoản', 'Số tiền (VNĐ)', 'Tỷ trọng']} rows={rows.map((r) => [r.label, String(r.n), r.value, share(r.value)])} total={['Tổng', String(nKhoan), total, '100%']} />
      ) : (
        <div ref={tip.ref} className="relative select-none flex flex-wrap items-center justify-center gap-x-10 gap-y-3 min-h-[250px]" onMouseLeave={tip.hide} data-testid={testId}>
          <svg viewBox="0 0 220 220" className="w-[220px] h-[220px] shrink-0" role="img" aria-label={title}>
            {arcs.length === 1 ? (
              <circle cx="110" cy="110" r="104" fill={arcs[0].color} className="cursor-pointer" onMouseMove={(e) => tip.show(e, tipBody(arcs[0]))} onDoubleClick={() => pick(arcs[0])} />
            ) : (
              arcs.map((x) => (
                <path
                  key={x.key}
                  d={arcPath(110, 110, 104, x.a0, x.a1)}
                  fill={x.color}
                  stroke="#fff"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  className="hover:opacity-85 cursor-pointer"
                  onMouseMove={(e) => tip.show(e, tipBody(x))}
                  onDoubleClick={() => pick(x)}
                />
              ))
            )}
          </svg>
          <div className="space-y-2 text-[12px]">
            {slices.map((x) => (
              <div key={x.key} className="grid grid-cols-[12px_auto] gap-x-2 items-start cursor-pointer" onMouseMove={(e) => tip.show(e, tipBody(x))} onDoubleClick={() => pick(x)}>
                <span className="w-2.5 h-2.5 mt-[3px] rounded-[2px]" style={{ background: x.color }} />
                <span>
                  <span className="text-slate-700">{nameOf(x)}</span>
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

/** 1 biểu đồ = 1 bộ lọc riêng (hook nằm trong component riêng của từng biểu đồ). */
const Chart: React.FC<{ all: Payable[]; metric: Metric; dim: Dim; pie?: boolean; title: string; note: string; icon: React.ElementType; color: string; onPick: OnPick }> = ({
  all,
  metric,
  dim,
  pie,
  title,
  note,
  icon,
  color,
  onPick,
}) => {
  const id = `ap-dash-${metric}-${dim}`;
  const f = useChartFilter(all, id);
  const today = todayIso();
  const rows = useMemo(() => groupBy(f.items, dim, metric, today), [f.items, dim, metric, today]);
  const full = `${title} ${DIM_TITLE[dim]}`;
  return pie ? (
    <PiePanel title={full} rows={rows} note={note} f={f} onPick={onPick} testId={id} />
  ) : (
    <ColumnPanel title={full} icon={icon} color={color} dim={dim} rows={rows} note={note} f={f} onPick={onPick} testId={id} />
  );
};

const Section: React.FC<{ title: string; sub: string; children: React.ReactNode }> = ({ title, sub, children }) => (
  <section className="space-y-2">
    <div className="flex flex-wrap items-baseline gap-x-3 px-1">
      <h3 className="text-[13px] font-bold text-[#1e3a5f]">{title}</h3>
      <span className="text-[11.5px] text-slate-500">{sub}</span>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">{children}</div>
  </section>
);

export const PayableDashboard: React.FC<{ items: Payable[]; onPick: OnPick }> = ({ items, onPick }) => {
  const D3: Dim[] = ['division', 'project', 'requester'];
  const D2: Dim[] = ['division', 'project'];
  const mk = (metric: Metric, dims: Dim[], title: string, note: string, icon: React.ElementType, color: string, pieDivision = false) =>
    dims.map((d) => <Chart key={`${metric}-${d}`} all={items} metric={metric} dim={d} pie={pieDivision && d === 'division'} title={title} note={note} icon={icon} color={color} onPick={onPick} />);
  return (
    <div className="space-y-3" data-testid="ap-dashboard">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]">
        <BarChart3 size={13} className="text-[#1f5fa8]" />
        <span className="text-slate-500">Mỗi biểu đồ có bộ lọc Khối / Dự án riêng ngay trên biểu đồ. Số tiền quy đổi VNĐ. Kích đúp vào một cột / miếng để xem các khoản tương ứng ở tab Thông số chính.</span>
        <span className="ml-auto text-slate-500">{items.length} khoản được xem</span>
      </div>
      <Section title="1. Công nợ phải trả" sub="Σ Còn phải thanh toán của mọi khoản còn nợ">
        {mk('rem', D3, 'Công nợ phải trả', 'Σ Còn phải thanh toán', Wallet, COLOR.rem, true)}
      </Section>
      <Section title="2. Công nợ phải trả đến hạn hôm nay" sub="Khoản còn nợ có Hạn thanh toán = hôm nay">
        {mk('dueToday', D2, 'Đến hạn hôm nay', 'Σ Còn phải thanh toán, Hạn TT = hôm nay', CalendarClock, COLOR.dueToday)}
      </Section>
      <Section title="3. Công nợ phải trả trong vòng 7 ngày" sub="Khoản còn nợ có Hạn thanh toán từ hôm nay đến hôm nay + 7 ngày">
        {mk('due7', D2, 'Đến hạn trong 7 ngày', 'Σ Còn phải thanh toán, Hạn TT từ hôm nay đến +7 ngày', Hourglass, COLOR.due7)}
      </Section>
      <Section title="4. Công nợ phải trả đã lên kế hoạch thanh toán hôm nay" sub="Lần kế hoạch còn chờ chi có ngày dự kiến = hôm nay">
        {mk('planToday', D3, 'Kế hoạch thanh toán hôm nay', 'Σ Còn phải chi của lần kế hoạch hôm nay', CalendarCheck, COLOR.planToday)}
      </Section>
      <Section title="5. Công nợ phải trả đã lên kế hoạch thanh toán trong 7 ngày tới" sub="Lần kế hoạch còn chờ chi có ngày dự kiến từ hôm nay đến hôm nay + 7 ngày">
        {mk('plan7', D3, 'Kế hoạch thanh toán 7 ngày tới', 'Σ Còn phải chi của các lần kế hoạch trong 7 ngày', BarChart3, COLOR.plan7)}
      </Section>
    </div>
  );
};
