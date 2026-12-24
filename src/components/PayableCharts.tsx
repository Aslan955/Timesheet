/**
 * Công nợ phải trả › tab Dashboard — 5 tiêu chí, MỖI tiêu chí 1 biểu đồ (D-28): chọn "Nhóm theo" Khối / Dự án / Người đề nghị
 * ngay trên tiêu đề, bộ lọc riêng Khối → Dự án (mặc định Toàn công ty). Mọi biểu đồ là cột đứng (bỏ biểu đồ tròn).
 *  1. Công nợ phải trả · 2. Đến hạn hôm nay · 3. Đến hạn trong vòng 7 ngày (hôm nay → +7)
 *  4. Đã lên kế hoạch thanh toán hôm nay · 5. Đã lên kế hoạch thanh toán trong 7 ngày tới
 * Số tiền = VNĐ. Công nợ = Σ còn phải thanh toán; kế hoạch = Σ còn phải chi của lần kế hoạch còn chờ chi (tỷ giá dòng).
 * Vẽ bằng HTML/CSS/SVG; mỗi biểu đồ có chế độ xem dạng bảng; kích đúp vào 1 cột ⇒ mở tab danh sách (Công nợ phải trả / dài hạn) lọc đúng các khoản đó.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarCheck, CalendarClock, Filter, Hourglass, Wallet } from 'lucide-react';
import { Panel, Segmented } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { DataTable, TipRow, divRank, pct, short, useTip } from './ReceivableCharts';
import { Payable, addDays, openPlansOf, planRemOf, remFxOf, remVndOf, todayIso } from '../business/payableStore';

const NO_DIV = 'Chưa gán khối';
const NO_PROJ = '(Không có mã dự án)';
const NO_REQ = '(Chưa có người đề nghị)';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const COLOR = { rem: '#1f4e79', dueToday: '#9f2a40', due7: '#f47230', planToday: '#0f766e', plan7: '#257de0' };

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
const useChartFilter = (all: Payable[], id: string, lead?: React.ReactNode) => {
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
      {lead ?? <Filter size={12} className="text-[#1f5fa8] shrink-0" />}
      <span className="flex items-center gap-1.5">
        Khối
        <SearchSelect
          value={div}
          onChange={(v) => (setDivS(v), setProj(''))}
          options={divOpts.map((d) => ({ value: d, label: d }))}
          allLabel="Tất cả"
          placeholder="Tìm khối…"
          className="w-[96px]"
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
          className="w-[146px]"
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

const COLS = (n: number) => `repeat(${Math.max(1, n)}, minmax(0, 1fr))`;
type PanelCtl = { view: View; actions: React.ReactNode; className?: string; side?: boolean };
/** Danh sách tỷ trọng cạnh biểu đồ rộng: tên · số tiền · % (thanh nhỏ) · số khoản; kích đúp như cột. */
const ShareList: React.FC<{ rows: Row[]; total: number; color: string; unitLabel: string; onPick: (r: Row) => void; testId: string }> = ({ rows, total, color, unitLabel, onPick, testId }) => {
  const maxV = Math.max(0, ...rows.map((r) => r.value));
  return (
  <div className="rounded-[4px] border border-slate-200 bg-[#f8fafc]" data-testid={testId}>
    <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
      <span>Tỷ trọng theo {unitLabel.toLowerCase()}</span>
      <span className="font-normal text-slate-500">{rows.length} nhóm</span>
    </div>
    <div className="max-h-[232px] overflow-y-auto divide-y divide-slate-100">
      {rows.map((r) => {
        const sh = total ? r.value / total : 0;
        const len = maxV ? Math.max(0.02, r.value / maxV) : 0; // thanh dài theo nhóm lớn nhất (như cột)
        return (
          <div
            key={r.key}
            className="grid grid-cols-[128px_minmax(0,1fr)_52px_44px_50px] items-center gap-2 px-3 py-[7px] text-[12px] cursor-pointer hover:bg-white"
            title={`${r.tip}${r.sub ? ` · ${r.sub}` : ''} — kích đúp để xem các khoản`}
            onDoubleClick={() => onPick(r)}
          >
            <span className="truncate text-slate-700">{r.label}</span>
            <span className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <span className="block h-full rounded-full" style={{ width: `${len * 100}%`, background: color }} />
            </span>
            <b className="text-right text-slate-800 tabular-nums">{short(r.value)}</b>
            <span className="text-right text-slate-500 tabular-nums">{(Math.round(sh * 1000) / 10).toLocaleString('en-US')}%</span>
            <span className="text-right text-[11px] text-slate-500">{r.n} khoản</span>
          </div>
        );
      })}
    </div>
  </div>
  );
};

const ColumnPanel: React.FC<{ title: string; icon: React.ElementType; color: string; dim: Dim; rows: Row[]; note: string; f: Filt; onPick: OnPick; testId: string } & PanelCtl> = ({ title, icon, color, dim, rows, note, f, onPick, testId, view, actions, className, side }) => {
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
    onPick(`${title.replace(/^\d+\.\s*/, '')} · ${DIM_HEAD[dim]} ${r.label}${dim !== 'division' && f.scopeText !== 'Toàn công ty' ? ` · ${f.scopeText}` : ''}`, r.ids, dim === 'division' ? r.key : f.div);
  return (
    <Panel title={`${title} (${unit.name})`} icon={icon} actions={actions} className={className}>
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
        <div className={side ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_430px] gap-4 items-start' : ''}>
        <div ref={tip.ref} className="relative select-none min-w-0" onMouseLeave={tip.hide} data-testid={testId}>
          <div className="overflow-x-auto">
          <div className="grid grid-cols-[44px_minmax(0,1fr)] pt-3" style={{ minWidth: 44 + bars.length * 48 }}>
            <div className="relative h-[200px]">
              {ticks.map((t) => (
                <span key={t} className="absolute right-2 translate-y-1/2 text-[10.5px] text-slate-500 tabular-nums" style={{ bottom: pct(t, top) }}>
                  {t.toFixed(dec)}
                </span>
              ))}
            </div>
            <div className="relative h-[200px] border-b border-l border-slate-400">
              {ticks.slice(1).map((t) => (
                <span key={t} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{ bottom: pct(t, top) }} />
              ))}
              <div className="absolute inset-0 grid" style={{ gridTemplateColumns: COLS(bars.length) }}>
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
                    {b.value > 0 && (
                      <span className="relative w-[58%] max-w-[72px] rounded-t-[4px]" style={{ height: pct(b.value / unit.v, top), background: color }}>
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-0.5 text-[10.5px] font-semibold text-slate-600 whitespace-nowrap tabular-nums">{short(b.value)}</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <span />
            <div className="grid pt-1" style={{ gridTemplateColumns: COLS(bars.length) }}>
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
        {side && <ShareList rows={rows} total={total} color={color} unitLabel={DIM_HEAD[dim]} onPick={pickOf} testId={`${testId}-share`} />}
        </div>
      )}
    </Panel>
  );
};

const DIMS: Dim[] = ['division', 'project', 'requester'];
/** 1 tiêu chí = 1 biểu đồ: chọn Nhóm theo Khối / Dự án / Người đề nghị; bộ lọc Khối → Dự án giữ nguyên khi đổi nhóm. */
const Chart: React.FC<{ all: Payable[]; metric: Metric; title: string; note: string; icon: React.ElementType; color: string; onPick: OnPick; side?: boolean }> = ({
  all,
  metric,
  title,
  note,
  icon,
  color,
  onPick,
  side,
}) => {
  const [dim, setDim] = useState<Dim>('division');
  const [view, setView] = useState<View>('chart');
  const lead = (
    <span className="flex items-center gap-1.5 pr-2 border-r border-slate-300" data-testid={`ap-dash-${metric}-dim`}>
      Nhóm theo
      <Segmented options={DIMS.map((d) => ({ key: d, label: DIM_HEAD[d] }))} value={dim} onChange={setDim} />
    </span>
  );
  const f = useChartFilter(all, `ap-dash-${metric}`, lead);
  const today = todayIso();
  const rows = useMemo(() => groupBy(f.items, dim, metric, today), [f.items, dim, metric, today]);
  const full = `${title} ${DIM_TITLE[dim]}`;
  const id = `ap-dash-${metric}-${dim}`;
  const actions = <ViewSwitch value={view} onChange={setView} />;
  const ctl = { view, actions, side };
  return <ColumnPanel title={full} icon={icon} color={color} dim={dim} rows={rows} note={note} f={f} onPick={onPick} testId={id} {...ctl} />;
};

export const PayableDashboard: React.FC<{ items: Payable[]; onPick: OnPick; tools?: React.ReactNode }> = ({ items, onPick, tools }) => (
  <div className="space-y-3" data-testid="ap-dashboard">
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]">
      <BarChart3 size={13} className="text-[#1f5fa8]" />
      <span className="text-slate-500">Chọn Nhóm theo Khối / Dự án / Người đề nghị và lọc Khối / Dự án ngay trên từng biểu đồ. Số tiền quy đổi VNĐ. Gồm cả công nợ phải trả dài hạn. Kích đúp vào cột để xem các khoản ở tab danh sách.</span>
      <span className="ml-auto flex items-center gap-2 text-slate-500">
        {tools}
        {items.length} khoản được xem
      </span>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 [&>*:first-child]:lg:col-span-2">
      <Chart all={items} metric="rem" side title="1. Công nợ phải trả" note="Σ Còn phải thanh toán của mọi khoản còn nợ" icon={Wallet} color={COLOR.rem} onPick={onPick} />
      <Chart all={items} metric="dueToday" title="2. Đến hạn hôm nay" note="Σ Còn phải thanh toán, Hạn TT = hôm nay" icon={CalendarClock} color={COLOR.dueToday} onPick={onPick} />
      <Chart all={items} metric="due7" title="3. Đến hạn trong 7 ngày" note="Σ Còn phải thanh toán, Hạn TT đến +7 ngày" icon={Hourglass} color={COLOR.due7} onPick={onPick} />
      <Chart all={items} metric="planToday" title="4. Kế hoạch thanh toán hôm nay" note="Σ Còn phải chi của lần kế hoạch, ngày dự kiến = hôm nay" icon={CalendarCheck} color={COLOR.planToday} onPick={onPick} />
      <Chart all={items} metric="plan7" title="5. Kế hoạch thanh toán 7 ngày tới" note="Σ Còn phải chi của lần kế hoạch, ngày dự kiến đến +7 ngày" icon={BarChart3} color={COLOR.plan7} onPick={onPick} />
    </div>
  </div>
);
