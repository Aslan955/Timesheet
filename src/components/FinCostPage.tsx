/**
 * FinCostPage — "CP tài chính" (Quản trị dự án & Tài chính).
 *
 *  CP tài chính tháng = IF(Luỹ kế dòng tiền cuối kỳ > 0, 0, −Luỹ kế cuối kỳ × Lãi suất tháng), CP tài chính cộng vào Dòng tiền chi cùng tháng — src/business/finCostStore.ts.
 *  Nguồn: Dòng tiền thu ← lần thu tiền ở Công nợ phải thu · Chi phí sản xuất / Chi phí kinh doanh / Chi phí chung ← số thực tế Báo cáo hiệu quả dự án
 *         · CP quản lý phân bổ ← màn CP quản lý phân bổ từ tập đoàn · Lãi suất ← CFO nhập theo mốc hiệu lực.
 *  4 tab: Tổng quan (khối / công ty) · Chi tiết dự án (bảng tháng như file Excel) · Lãi suất (CFO) · Phân quyền.
 *  Giao diện theo Báo cáo hiệu quả dự án (khung ERP: src/components/erp/Erp.tsx).
 */
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, BarChart3, Building2, Calculator, Check, FileDown, Filter, FolderKanban, History, Info, Percent, PenLine, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { DIVISIONS, bizStatusLabel, useBusinessProjects } from '../business/BusinessProjectContext';
import { isAllocatable } from '../business/mgmtAllocStore';
import { useFinFlows } from '../business/useFinFlows';
import {
  DEFAULT_FIN_PERMS,
  FIN_GDK_DIVISION,
  FIN_PERMS,
  FIN_ROLES,
  FinPerm,
  FinRole,
  FlowRow,
  addMonth,
  monthRange,
  computeFlow,
  currentMonth,
  finCan,
  finCanView,
  finDenyMsg,
  finViewDivision,
  fmtMonth,
  fmtRate,
  rateAt,
  pastMonthsOf,
  rateMixText,
  rateOn,
  removeRate,
  today,
  addDay,
  fmtDate,
  resetFinPerms,
  saveRate,
  setFinPerm,
  useFinCost,
  closedMonthOf,
} from '../business/finCostStore';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Segmented, erp } from './erp/Erp';

const CRUMBS = ['Quản trị dự án & Tài chính', 'CP tài chính'];
const ALL = 'Toàn công ty';
const YEARS = ['2026', '2025'];
const vnd = (n: number) => Math.round(n).toLocaleString('en-US');
const dmy = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const dmyhm = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** Số âm tô đỏ (dòng tiền âm / luỹ kế âm). */
const Num: React.FC<{ n: number; zero?: string; bold?: boolean }> = ({ n, zero = '0', bold }) => (
  <span className={`${n < 0 ? 'text-rose-600' : ''} ${bold ? 'font-semibold' : ''}`}>{Math.round(n) === 0 ? zero : vnd(n)}</span>
);
type Flash = (msg: string, kind?: 'ok' | 'error') => void;

/** Dải lọc một hàng — giống Báo cáo hiệu quả dự án. */
const FilterBar: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 bg-[#f3f6fa] border border-slate-200 rounded-[4px] [&_input]:h-7 [&_select]:h-7 [&_input]:text-[12px] [&_select]:text-[12px]">
    <span className="flex items-center gap-1.5 text-[12px] font-bold text-[#1e3a5f] pr-3 border-r border-slate-300 whitespace-nowrap">
      <Filter size={13} className="text-[#1f5fa8]" /> Lọc
    </span>
    {children}
    {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
  </div>
);
const FilterCell: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className = '' }) => (
  <label className={`flex items-center gap-1.5 min-w-0 ${className}`}>
    <span className="text-[12px] text-slate-600 whitespace-nowrap">{label}</span>
    {children}
  </label>
);

// ==========================================================================
// Dữ liệu dùng chung các tab
// ==========================================================================
/** Dự án trong phạm vi xem + chuỗi tháng CP tài chính của từng dự án (tính đến tháng chốt số). */
const useFinData = (role: FinRole) => {
  const { projects } = useBusinessProjects();
  const { st, flows, to, now } = useFinFlows(projects);
  const ownDiv = finViewDivision(st, role);
  const scoped = useMemo(
    () =>
      projects
        .filter(isAllocatable)
        .filter((p) => !ownDiv || p.division === ownDiv)
        .sort((a, b) => a.division.localeCompare(b.division) || a.masterCode.localeCompare(b.masterCode)),
    [projects, ownDiv],
  );
  return { st, scoped, flows, to, now, ownDiv };
};

/** Tổng hợp 1 dự án trong 1 năm (Luỹ kế đầu năm mang sang từ năm trước). */
const yearAgg = (rows: FlowRow[], year: string) => {
  const ys = rows.filter((r) => r.month.startsWith(year));
  const before = rows.filter((r) => r.month < `${year}-01`);
  const open = ys[0]?.open ?? before[before.length - 1]?.close ?? 0;
  const sum = (k: 'thu' | 'chi' | 'diff' | 'fin') => ys.reduce((a, r) => a + r[k], 0);
  return {
    has: ys.length > 0,
    open,
    thu: sum('thu'),
    chi: sum('chi'),
    diff: sum('diff'),
    close: ys[ys.length - 1]?.close ?? open,
    fin: sum('fin'),
    negMonths: ys.filter((r) => r.close < 0).length,
    byMonth: new Map(ys.map((r) => [r.month, r])),
  };
};

// ==========================================================================
// Page
// ==========================================================================
export const FinCostPage: React.FC<{ onNavigate?: (item: string) => void }> = ({ onNavigate }) => {
  const [role, setRole] = useState<FinRole>('CFO');
  const [tab, setTab] = useState<'overview' | 'project' | 'rate' | 'perm'>('overview');
  const [projectId, setProjectId] = useState('');
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3000);
  };
  const data = useFinData(role);
  const { st } = data;
  const canExport = finCan(st, role, 'export');
  const curRate = rateAt(st.rates, data.now);

  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Chi phí tài chính dự án"
        actions={
          <Btn
            icon={FileDown}
            disabled={!canExport || !finCanView(st, role)}
            title={canExport ? undefined : finDenyMsg(role, 'export')}
            onClick={() => flash('Prototype: xuất Excel CP tài chính (tổng hợp theo dự án + bảng tháng từng dự án).')}
          >
            Xuất Excel
          </Btn>
        }
        meta={[
          { label: 'Tính đến (tháng chốt số)', value: data.to ? fmtMonth(data.to) : <span className="text-rose-700">chưa có số thực tế</span> },
          { label: 'Lãi suất hiện hành', value: curRate === null ? <span className="text-rose-700">chưa nhập</span> : `${fmtRate(curRate)}/tháng` },
          { label: 'Phạm vi lãi suất', value: 'Chung toàn công ty' },
        ]}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key="toast"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed top-16 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`}
          >
            {toast.kind === 'error' ? <AlertTriangle size={14} className="shrink-0" /> : <Check size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
        Vai trò thử nghiệm
        <Segmented options={FIN_ROLES.map((r) => ({ key: r, label: r === 'GĐK' ? `GĐK (khối ${FIN_GDK_DIVISION})` : r }))} value={role} onChange={setRole} />
        <span className="text-slate-500" data-testid="fin-role-perms">
          Quyền: {st.perms[role].length ? st.perms[role].map((k) => FIN_PERMS.find((x) => x.key === k)!.label).join(' · ') : <span className="text-rose-700">không có quyền nào</span>}
        </span>
      </div>

      <FolderTabs
        tabs={[
          { key: 'overview', label: 'Tổng quan cả khối / công ty', icon: Building2 },
          { key: 'project', label: 'Chi tiết dự án', icon: FolderKanban },
          { key: 'rate', label: 'Lãi suất (CFO)', icon: Percent },
          { key: 'perm', label: 'Phân quyền', icon: ShieldCheck },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'perm' ? (
        <PermTab role={role} flash={flash} />
      ) : !finCanView(st, role) ? (
        <Panel collapsible title="Không có quyền xem" icon={ShieldCheck}>
          <p className="text-[12px] text-slate-600" data-testid="fin-no-view">
            {finDenyMsg(role, 'view')} Cấp quyền <b>Xem (khối phụ trách)</b> hoặc <b>Xem toàn công ty</b> ở tab Phân quyền để vào màn này.
          </p>
        </Panel>
      ) : tab === 'overview' ? (
        <OverviewTab data={data} onOpenProject={(id) => (setProjectId(id), setTab('project'))} />
      ) : tab === 'project' ? (
        <ProjectTab data={data} projectId={projectId} onProjectChange={setProjectId} onNavigate={onNavigate} />
      ) : (
        <RateTab role={role} flash={flash} />
      )}
    </ErpPage>
  );
};
type FinData = ReturnType<typeof useFinData>;

// ==========================================================================
// Biểu đồ cột (dương xanh, âm đỏ) — dùng cho CP tài chính / luỹ kế theo tháng
// ==========================================================================
const BarChart: React.FC<{ points: { label: string; value: number; title?: string }[]; height?: number; color?: string }> = ({ points, height = 200, color }) => {
  const W = 960;
  const pad = { l: 64, r: 8, t: 12, b: 24 };
  const max = Math.max(0, ...points.map((p) => p.value));
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const y = (v: number) => pad.t + ((max - v) / span) * (height - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / Math.max(points.length, 1);
  const short = (v: number) => (Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(1)} tỷ` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(0)} tr` : vnd(v));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" style={{ height }} role="img">
      {[max, (max + min) / 2, min].map((v, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
          <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#64748b">
            {short(v)}
          </text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
      {points.map((p, i) => {
        const top = Math.min(y(p.value), y(0));
        const h = Math.max(Math.abs(y(p.value) - y(0)), p.value ? 1 : 0);
        return (
          <g key={i}>
            <rect x={pad.l + i * bw + bw * 0.18} y={top} width={bw * 0.64} height={h} fill={color || (p.value < 0 ? '#e11d48' : '#2a78d6')} rx="1">
              <title>{p.title || `${p.label}: ${vnd(p.value)}`}</title>
            </rect>
            <text x={pad.l + i * bw + bw / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="#64748b">
              {p.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const FormulaNote: React.FC = () => (
  <div className="px-3 py-2 bg-white border border-slate-200 rounded-[4px] text-[12px] text-slate-600 leading-relaxed" data-testid="fin-formula">
    <b className="text-slate-700">Công thức:</b> Chênh lệch kỳ này = <b>Dòng tiền thu</b> − <b>Dòng tiền chi</b> · Luỹ kế cuối kỳ = Luỹ kế kỳ trước + Chênh lệch kỳ này (tháng đầu
    của dự án: Luỹ kế kỳ trước = 0) · <b>CP tài chính = IF(Luỹ kế cuối kỳ &gt; 0; 0; −Luỹ kế cuối kỳ × Lãi suất tháng)</b>.{' '}
    <span className="text-slate-500">
      Dòng tiền thu = tiền thu trong tháng (Công nợ phải thu + sổ Dòng tiền thu đã import — như Báo cáo hiệu quả dự án). Dòng tiền chi = Chi phí sản xuất + Chi phí kinh doanh + Chi phí chung (số thực tế — Báo cáo hiệu quả dự án) + CP quản lý phân bổ
      từ tập đoàn (ver chốt mới nhất; tháng Kế toán chưa chốt = 0) + CP tài chính cùng tháng (hệ thống tự tính vòng). Lãi suất tháng: mốc đổi giữa tháng ⇒ bình quân theo số ngày áp từng mức. Tính đến tháng chốt số của chỉ tiêu Chi phí; dự án Đóng dừng ở tháng đóng.
    </span>
  </div>
);

// ==========================================================================
// Tab 1 — Tổng quan cả khối / công ty
// ==========================================================================
const OverviewTab: React.FC<{ data: FinData; onOpenProject: (id: string) => void }> = ({ data, onOpenProject }) => {
  const { st, scoped, flows, to, ownDiv } = data;
  const [year, setYear] = useState((to || data.now).slice(0, 4));
  const [divisionPick, setDivision] = useState(ALL);
  const division = ownDiv ?? divisionPick;
  const [q, setQ] = useState('');
  const [onlyFin, setOnlyFin] = useState(false);
  const [view, setView] = useState<'sum' | 'fin' | 'close'>('sum');
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= to);

  const rows = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return scoped
      .filter((p) => division === ALL || p.division === division)
      .filter((p) => !kw || `${p.masterCode} ${p.name}`.toLowerCase().includes(kw))
      .map((p) => ({ p, a: yearAgg(flows.get(p.id) || [], year) }))
      .filter(({ a }) => a.has)
      .filter(({ a }) => !onlyFin || a.fin > 0);
  }, [scoped, division, q, flows, year, onlyFin]);

  const tot = rows.reduce(
    (t, { a }) => ({ open: t.open + a.open, thu: t.thu + a.thu, chi: t.chi + a.chi, diff: t.diff + a.diff, close: t.close + a.close, fin: t.fin + a.fin }),
    { open: 0, thu: 0, chi: 0, diff: 0, close: 0, fin: 0 },
  );
  const negNow = rows.filter(({ a }) => a.close < 0).length;
  const scope = division === ALL ? 'Toàn công ty' : `Khối ${division}`;
  const monthFin = months.map((m) => rows.reduce((s, { a }) => s + (a.byMonth.get(m)?.fin || 0), 0));
  const khois = [...new Set(rows.map((r) => r.p.division))];

  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  const cell = (a: ReturnType<typeof yearAgg>, m: string) => {
    const r = a.byMonth.get(m);
    if (!r) return null;
    return view === 'fin' ? r.fin : r.close;
  };
  const sumCols = ['Luỹ kế đầu năm', 'Dòng tiền thu', 'Dòng tiền chi (gồm CP tài chính)', 'Chênh lệch', 'Luỹ kế cuối kỳ', 'Tháng âm', 'CP tài chính'];
  const sumVals = (a: { open: number; thu: number; chi: number; diff: number; close: number; fin: number }, neg?: number) => [
    <Num n={a.open} />,
    <Num n={a.thu} />,
    <Num n={a.chi} />,
    <Num n={a.diff} />,
    <Num n={a.close} bold />,
    neg === undefined ? '' : neg || '',
    <span className="font-semibold text-[#b45309]">{a.fin ? vnd(a.fin) : '0'}</span>,
  ];

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <Segmented
            options={[
              { key: 'sum', label: 'Tổng hợp năm' },
              { key: 'fin', label: 'CP tài chính theo tháng' },
              { key: 'close', label: 'Luỹ kế cuối kỳ theo tháng' },
            ]}
            value={view}
            onChange={setView}
          />
        }
      >
        <FilterCell label="Năm">
          <select value={year} onChange={(e) => setYear(e.target.value)} className={`${erp.input} w-auto`}>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </FilterCell>
        <FilterCell label="Khối">
          <select
            value={division}
            disabled={!!ownDiv}
            onChange={(e) => setDivision(e.target.value)}
            className={`${erp.input} w-auto disabled:bg-slate-100`}
            title={ownDiv ? `Chỉ có quyền xem khối phụ trách (${ownDiv})` : undefined}
            data-testid="fin-khoi"
          >
            <option>{ALL}</option>
            {DIVISIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </FilterCell>
        <FilterCell label="Dự án">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mã / tên dự án" className={`${erp.input} w-52`} />
        </FilterCell>
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
          <input type="checkbox" checked={onlyFin} onChange={(e) => setOnlyFin(e.target.checked)} /> Chỉ dự án phát sinh CP tài chính
        </label>
      </FilterBar>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <KpiBox label="Dòng tiền thu" value={vnd(tot.thu)} valueText={vnd(tot.thu)} sub={`${scope} · năm ${year}`} />
        <KpiBox label="Dòng tiền chi (gồm CP tài chính)" value={vnd(tot.chi)} valueText={vnd(tot.chi)} sub="SX + KD + Chi phí chung + CP quản lý phân bổ + CP tài chính" />
        <KpiBox label="Luỹ kế dòng tiền cuối kỳ" value={<Num n={tot.close} />} valueText={vnd(tot.close)} tone={tot.close < 0 ? 'bad' : 'good'} sub={`Đến ${fmtMonth(months[months.length - 1] || '')}`} />
        <KpiBox label="Tổng CP tài chính" value={vnd(tot.fin)} valueText={vnd(tot.fin)} tone={tot.fin > 0 ? 'bad' : 'neutral'} sub={`Năm ${year} · ${rows.length} dự án`} />
        <KpiBox label="Dự án đang âm luỹ kế" value={`${negNow} / ${rows.length}`} tone={negNow ? 'bad' : 'good'} sub="Âm ⇒ phát sinh CP tài chính" />
      </div>

      <Panel collapsible title={`CP tài chính theo tháng — ${scope} · năm ${year}`} icon={BarChart3}>
        <BarChart points={months.map((m, i) => ({ label: `T${m.slice(5)}`, value: monthFin[i], title: `${fmtMonth(m)}: CP tài chính ${vnd(monthFin[i])} VNĐ` }))} color="#eb6834" />
      </Panel>

      <FormulaNote />

      <Panel collapsible title="Chi tiết theo dự án" icon={FolderKanban} noPad footer={`ĐVT: VNĐ. Bấm mã dự án để xem bảng tính theo tháng. Số âm tô đỏ. Chỉ tính đến tháng chốt số ${to ? fmtMonth(to) : '—'} — các tháng sau chưa đủ số thực tế chi phí nên chưa tính.`}>
        <div className="overflow-x-auto max-h-[560px]">
          <table className={erp.table} data-testid="fin-overview-table">
            <thead className="sticky top-0 z-[3]">
              <tr>
                <th className={`${th} text-left border-t-0 border-l-0 w-[64px]`}>Khối</th>
                <th className={`${th} text-left border-t-0 min-w-[280px]`}>Dự án</th>
                {view === 'sum'
                  ? sumCols.map((h) => (
                      <th key={h} className={`${th} text-right border-t-0`}>
                        {h}
                      </th>
                    ))
                  : months.map((m) => (
                      <th key={m} className={`${th} text-right border-t-0 min-w-[96px]`} title={`Lãi suất ${fmtRate(rateAt(st.rates, m))}/tháng`}>
                        T{m.slice(5)}
                      </th>
                    ))}
                {view !== 'sum' && <th className={`${th} text-right border-t-0 border-r-0`}>{view === 'fin' ? 'Cả năm' : 'Cuối năm'}</th>}
              </tr>
            </thead>
            <tbody>
              {khois.map((k) => {
                const group = rows.filter((r) => r.p.division === k);
                const g = group.reduce(
                  (t, { a }) => ({ open: t.open + a.open, thu: t.thu + a.thu, chi: t.chi + a.chi, diff: t.diff + a.diff, close: t.close + a.close, fin: t.fin + a.fin }),
                  { open: 0, thu: 0, chi: 0, diff: 0, close: 0, fin: 0 },
                );
                return (
                  <React.Fragment key={k}>
                    {group.map(({ p, a }, i) => (
                      <tr key={p.id} className="hover:bg-[#eaf2fc]">
                        {i === 0 && (
                          <td rowSpan={group.length} className={`${td} border-l-0 align-top font-semibold text-[#1e3a5f] bg-white`}>
                            {k}
                          </td>
                        )}
                        <td className={`${td} max-w-[320px] truncate`} title={`${p.masterCode} — ${p.name} · ${bizStatusLabel(p.status)}`}>
                          <button type="button" onClick={() => onOpenProject(p.id)} className={`${erp.code} font-semibold hover:underline cursor-pointer`} data-testid={`fin-open-${p.masterCode}`}>
                            {p.masterCode}
                          </button>{' '}
                          <span className="text-slate-600">{p.name}</span>
                        </td>
                        {view === 'sum'
                          ? sumVals(a, a.negMonths).map((v, j) => (
                              <td key={j} className={`${num} ${j === sumCols.length - 1 ? 'border-r-0 bg-amber-50/60' : ''}`}>
                                {v}
                              </td>
                            ))
                          : months.map((m) => {
                              const v = cell(a, m);
                              return (
                                <td key={m} className={`${num} ${view === 'fin' && v ? 'bg-amber-50/60' : ''}`}>
                                  {v === null ? '' : view === 'fin' ? (v ? vnd(v) : '') : <Num n={v} />}
                                </td>
                              );
                            })}
                        {view !== 'sum' && <td className={`${num} border-r-0 font-semibold`}>{view === 'fin' ? vnd(a.fin) : <Num n={a.close} />}</td>}
                      </tr>
                    ))}
                    <tr className="bg-[#eef3f9] font-semibold text-[#1e3a5f]">
                      <td className={`${td} border-l-0`} />
                      <td className={td}>Cộng khối {k}</td>
                      {view === 'sum'
                        ? sumVals(g).map((v, j) => (
                            <td key={j} className={`${num} ${j === sumCols.length - 1 ? 'border-r-0' : ''}`}>
                              {v}
                            </td>
                          ))
                        : months.map((m) => (
                            <td key={m} className={num}>
                              {view === 'fin'
                                ? vnd(group.reduce((s, { a }) => s + (a.byMonth.get(m)?.fin || 0), 0))
                                : <Num n={group.reduce((s, { a }) => s + (a.byMonth.get(m)?.close || 0), 0)} />}
                            </td>
                          ))}
                      {view !== 'sum' && <td className={`${num} border-r-0`}>{view === 'fin' ? vnd(g.fin) : <Num n={g.close} />}</td>}
                    </tr>
                  </React.Fragment>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={view === 'sum' ? sumCols.length + 2 : months.length + 3} className={`${erp.td} border-x-0 text-center text-slate-400 py-8`}>
                    Không có dự án phát sinh dòng tiền trong năm {year} theo bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 z-[3]">
                <tr className="bg-[#fff6d6] font-bold text-[#1e3a5f]">
                  <td className={`${td} border-l-0 bg-[#fff6d6]`} />
                  <td className={`${td} bg-[#fff6d6]`}>Tổng cộng — {scope}</td>
                  {view === 'sum'
                    ? sumVals(tot).map((v, j) => (
                        <td key={j} className={`${num} bg-[#fff6d6] ${j === sumCols.length - 1 ? 'border-r-0' : ''}`}>
                          {v}
                        </td>
                      ))
                    : months.map((m, i) => (
                        <td key={m} className={`${num} bg-[#fff6d6]`}>
                          {view === 'fin' ? vnd(monthFin[i]) : <Num n={rows.reduce((s, { a }) => s + (a.byMonth.get(m)?.close || 0), 0)} />}
                        </td>
                      ))}
                  {view !== 'sum' && <td className={`${num} bg-[#fff6d6] border-r-0`}>{view === 'fin' ? vnd(tot.fin) : <Num n={tot.close} />}</td>}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
    </div>
  );
};

// ==========================================================================
// Tab 2 — Chi tiết dự án (bảng tháng như file Excel)
// ==========================================================================
type LineDef = {
  key: string;
  label: string;
  hint?: string;
  v: (r: FlowRow) => number;
  /** Cột "Cả kỳ": sum = cộng các tháng · first = tháng đầu · last = tháng cuối · none = để trống. */
  total: 'sum' | 'first' | 'last' | 'none';
  kind?: 'main' | 'sub' | 'cum' | 'rate' | 'result';
  link?: string;
};

const ProjectTab: React.FC<{ data: FinData; projectId: string; onProjectChange: (id: string) => void; onNavigate?: (item: string) => void }> = ({
  data,
  projectId,
  onProjectChange,
  onNavigate,
}) => {
  const { st, scoped, flows, to, now } = data;
  const withFlow = scoped.filter((p) => (flows.get(p.id) || []).length);
  const p = withFlow.find((x) => x.id === projectId) || withFlow.find((x) => (flows.get(x.id) || []).some((r) => r.fin > 0)) || withFlow[0];
  const [period, setPeriod] = useState<string>('all');
  const [showParts, setShowParts] = useState(true);
  if (!p) return <p className="text-[12px] text-slate-500">Chưa có dự án phát sinh dòng tiền trong phạm vi xem.</p>;

  const all = flows.get(p.id) || [];
  const years = [...new Set(all.map((r) => r.month.slice(0, 4)))];
  const rows = period === 'all' ? all : all.filter((r) => r.month.startsWith(period));
  const first = rows[0];
  const last = rows[rows.length - 1];
  const sum = (f: (r: FlowRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const negMonths = rows.filter((r) => r.close < 0).length;
  const rateChanges = new Map<string, string[]>();
  st.rates.forEach((x) => rateChanges.set(x.from.slice(0, 7), [...(rateChanges.get(x.from.slice(0, 7)) || []), fmtDate(x.from)]));
  /** Tháng sau chốt số đến tháng hiện tại: hiện xám, chưa tính. */
  const closedM = closedMonthOf(p);
  const pendEnd = closedM && closedM < now ? closedM : now;
  const pending = to && all.length ? monthRange(addMonth(to, 1), pendEnd).filter((m) => period === 'all' || m.startsWith(period)) : [];
  const pendingTip = `Chưa chốt số thực tế (số thực tế đến ${fmtMonth(to)}) — chưa tính CP tài chính`;

  const lines: LineDef[] = [
    { key: 'thu', label: 'Dòng tiền thu', hint: 'Số tiền thu trong tháng — Công nợ phải thu + sổ Dòng tiền thu đã import', v: (r) => r.thu, total: 'sum', kind: 'main', link: 'Công nợ phải thu' },
    {
      key: 'chi',
      label: 'Dòng tiền chi',
      hint: '= Chi phí sản xuất + Chi phí kinh doanh + Chi phí chung + CP quản lý phân bổ từ tập đoàn + Chi phí tài chính',
      v: (r) => r.chi,
      total: 'sum',
      kind: 'main',
    },
    ...(showParts
      ? ([
          { key: 'sx', label: 'Chi phí sản xuất', hint: 'Báo cáo hiệu quả dự án (sổ Chi thực tế)', v: (r) => r.sx, total: 'sum', kind: 'sub', link: 'Báo cáo hiệu quả dự án' },
          { key: 'kd', label: 'Chi phí kinh doanh', hint: 'Báo cáo hiệu quả dự án (sổ Chi thực tế)', v: (r) => r.kd, total: 'sum', kind: 'sub', link: 'Báo cáo hiệu quả dự án' },
          { key: 'vh', label: 'Chi phí chung', hint: 'Báo cáo hiệu quả dự án (phân bổ chi phí chung khối)', v: (r) => r.vh, total: 'sum', kind: 'sub', link: 'Báo cáo hiệu quả dự án' },
          { key: 'mgmt', label: 'CP quản lý phân bổ từ tập đoàn', hint: 'Màn CP quản lý phân bổ (MM × định mức) — ver chốt mới nhất của tháng', v: (r) => r.mgmt, total: 'sum', kind: 'sub', link: 'CP quản lý phân bổ' },
          { key: 'finIn', label: 'Chi phí tài chính', hint: 'Tính cùng tháng — bằng dòng Chi phí tài chính bên dưới', v: (r) => r.fin, total: 'sum', kind: 'sub' },
        ] as LineDef[])
      : []),
    { key: 'open', label: 'Luỹ kế dòng tiền kỳ trước', hint: 'Tháng đầu dự án = 0', v: (r) => r.open, total: 'first', kind: 'cum' },
    { key: 'diff', label: 'Chênh lệch kỳ này', hint: '= Dòng tiền thu − Dòng tiền chi', v: (r) => r.diff, total: 'sum' },
    { key: 'close', label: 'Luỹ kế dòng tiền cuối kỳ này', hint: '= Luỹ kế kỳ trước + Chênh lệch kỳ này', v: (r) => r.close, total: 'last', kind: 'cum' },
    { key: 'fin', label: 'Chi phí tài chính', hint: '= IF(Luỹ kế cuối kỳ > 0; 0; −Luỹ kế cuối kỳ × Lãi suất)', v: (r) => r.fin, total: 'sum', kind: 'result' },
    { key: 'rate', label: 'Lãi suất (%/tháng)', hint: 'CFO nhập — đổi giữa tháng thì bình quân theo ngày', v: (r) => r.rate ?? NaN, total: 'none', kind: 'rate' },
  ];
  const lineBg = (l: LineDef) => (l.kind === 'cum' ? 'bg-[#f8d9c4]' : l.kind === 'result' ? 'bg-amber-50' : l.kind === 'main' ? 'bg-[#f3f6fa]' : 'bg-white');
  const totalOf = (l: LineDef) => (l.total === 'sum' ? sum(l.v) : l.total === 'first' ? (first ? l.v(first) : 0) : l.total === 'last' ? (last ? l.v(last) : 0) : null);
  const chiTip = (r: FlowRow) =>
    `${fmtMonth(r.month)} — Dòng tiền chi ${vnd(r.chi)}\n  Chi phí sản xuất: ${vnd(r.sx)}\n+ Chi phí kinh doanh: ${vnd(r.kd)}\n+ Chi phí chung: ${vnd(r.vh)}\n+ CP quản lý phân bổ từ tập đoàn: ${vnd(r.mgmt)}\n+ Chi phí tài chính: ${vnd(r.fin)}`;
  const finTip = (r: FlowRow) =>
    r.rate === null
      ? `${fmtMonth(r.month)}: chưa có lãi suất ⇒ CP tài chính = 0`
      : r.close > 0
        ? `${fmtMonth(r.month)}: luỹ kế cuối kỳ ${vnd(r.close)} > 0 ⇒ CP tài chính = 0`
        : `${fmtMonth(r.month)}: −(luỹ kế cuối kỳ ${vnd(r.close)}) × ${fmtRate(r.rate)} = ${vnd(r.fin)}`;

  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showParts} onChange={(e) => setShowParts(e.target.checked)} data-testid="fin-show-parts" /> Hiện chi tiết dòng tiền chi
          </label>
        }
      >
        <FilterCell label="Dự án" className="flex-1 min-w-[260px] max-w-[460px]">
          <select value={p.id} onChange={(e) => (onProjectChange(e.target.value), setPeriod('all'))} className={`${erp.input} w-full min-w-0`} data-testid="fin-project">
            {DIVISIONS.map((d) => [d, withFlow.filter((x) => x.division === d)] as const)
              .filter(([, l]) => l.length)
              .map(([d, l]) => (
                <optgroup key={d} label={`Khối ${d}`}>
                  {l.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.masterCode} — {x.name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </FilterCell>
        <FilterCell label="Kỳ">
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className={`${erp.input} w-auto`}>
            <option value="all">Cả vòng đời dự án</option>
            {years.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>
        </FilterCell>
      </FilterBar>

      <Panel collapsible title="Thông tin dự án" icon={FolderKanban} noPad>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px] table-fixed min-w-[720px]">
            <tbody>
              {[
                [
                  ['Khối', p.division],
                  ['Tên dự án', p.name],
                  ['Thời gian dự án', `${dmy(p.startDate)} → ${p.closedAt ? `đóng ${dmy(p.closedAt)}` : dmy(p.endDate)}`],
                ],
                [
                  ['Mã dự án', <span className={`${erp.code} font-semibold`}>{p.masterCode}</span>],
                  ['Trạng thái', bizStatusLabel(p.status)],
                  ['Kỳ tính', `${fmtMonth(all[0]?.month || '')} → ${fmtMonth(all[all.length - 1]?.month || to)} (${all.length} tháng, ${closedM && closedM < to ? 'đến tháng đóng dự án' : 'đến tháng chốt số'})`],
                ],
              ].map((row, i) => (
                <tr key={i}>
                  {row.map(([k, v], j) => (
                    <React.Fragment key={j}>
                      <th className={`w-[12%] bg-[#f3f6fa] border border-slate-200 px-3 py-1.5 text-left font-medium text-slate-600 ${j === 0 ? 'border-l-0' : ''}`}>{k}</th>
                      <td className={`w-[21.3%] border border-slate-200 px-3 py-1.5 text-slate-800 truncate ${j === 2 ? 'border-r-0' : ''}`}>{v}</td>
                    </React.Fragment>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <KpiBox label="Dòng tiền thu" value={vnd(sum((r) => r.thu))} valueText={vnd(sum((r) => r.thu))} sub={period === 'all' ? 'Cả vòng đời' : `Năm ${period}`} />
        <KpiBox label="Dòng tiền chi (gồm CP tài chính)" value={vnd(sum((r) => r.chi))} valueText={vnd(sum((r) => r.chi))} sub={period === 'all' ? 'Cả vòng đời' : `Năm ${period}`} />
        <KpiBox
          label="Luỹ kế dòng tiền cuối kỳ"
          value={<Num n={last?.close || 0} />}
          valueText={vnd(last?.close || 0)}
          tone={(last?.close || 0) < 0 ? 'bad' : 'good'}
          sub={`Đến ${fmtMonth(last?.month || '')}`}
        />
        <KpiBox label="CP tài chính" value={vnd(sum((r) => r.fin))} valueText={vnd(sum((r) => r.fin))} tone={sum((r) => r.fin) > 0 ? 'bad' : 'neutral'} sub="Σ các tháng luỹ kế âm" />
        <KpiBox label="Số tháng luỹ kế âm" value={`${negMonths} / ${rows.length}`} tone={negMonths ? 'bad' : 'good'} sub="Tháng phát sinh CP tài chính" />
      </div>

      <Panel collapsible title="Luỹ kế dòng tiền cuối kỳ theo tháng" icon={BarChart3} actions={<span className="text-[11px] text-slate-500">Cột đỏ = luỹ kế âm ⇒ phát sinh CP tài chính</span>}>
        <BarChart points={rows.map((r) => ({ label: rows.length > 18 ? r.month.slice(5) : `T${r.month.slice(5)}/${r.month.slice(2, 4)}`, value: r.close, title: `${fmtMonth(r.month)}: luỹ kế cuối kỳ ${vnd(r.close)} · CP tài chính ${vnd(r.fin)}` }))} height={180} />
      </Panel>

      <FormulaNote />

      <Panel collapsible title="Bảng tính CP tài chính theo tháng" icon={Calculator} noPad footer="ĐVT: VNĐ. Rê chuột vào ô Dòng tiền chi để xem từng khoản chi, ô Chi phí tài chính để xem cách tính. ◆ = tháng đổi lãi suất. Cột xám = tháng sau tháng chốt số, chưa tính.">
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="fin-project-table">
            <thead>
              <tr>
                <th className={`${th} text-left border-t-0 border-l-0 sticky left-0 z-[2] min-w-[290px] shadow-[1px_0_0_#cbd5e1]`}>Chỉ tiêu</th>
                {rows.map((r) => (
                  <th key={r.month} className={`${th} text-right border-t-0 min-w-[104px]`}>
                    {rateChanges.has(r.month) && <span className="text-[#b45309] mr-0.5" title={`Đổi lãi suất từ ${rateChanges.get(r.month)!.join(', ')}`}>◆</span>}
                    {fmtMonth(r.month)}
                  </th>
                ))}
                {pending.map((m) => (
                  <th key={m} className={`${th} text-right border-t-0 min-w-[104px] !bg-slate-100 !text-slate-400`} title={pendingTip} data-testid="fin-pending-col">
                    {fmtMonth(m)}
                    <div className="text-[10px] font-normal">chưa chốt số</div>
                  </th>
                ))}
                <th className={`${th} text-right border-t-0 border-r-0 min-w-[120px]`}>{period === 'all' ? 'Cả vòng đời' : `Cả năm ${period}`}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const t = totalOf(l);
                const bg = lineBg(l);
                return (
                  <tr key={l.key} className={l.kind === 'main' || l.kind === 'result' || l.kind === 'cum' ? 'font-semibold' : ''} data-testid={`fin-line-${l.key}`}>
                    <td className={`${td} sticky left-0 z-[1] border-l-0 shadow-[1px_0_0_#cbd5e1] ${bg} ${l.kind === 'sub' ? 'pl-7 font-normal text-slate-600' : 'text-slate-800'}`}>
                      <div className="flex items-center gap-1.5">
                        {l.kind === 'sub' && <span className="text-slate-400">↳</span>}
                        {l.link && onNavigate ? (
                          <button type="button" onClick={() => onNavigate(l.link!)} className="hover:underline cursor-pointer text-left" title={`Mở màn ${l.link}`}>
                            {l.label}
                          </button>
                        ) : (
                          l.label
                        )}
                      </div>
                      {l.hint && <div className="text-[10.5px] font-normal text-slate-400 leading-tight whitespace-normal max-w-[300px]">{l.hint}</div>}
                    </td>
                    {rows.map((r) => {
                      const v = l.v(r);
                      return (
                        <td
                          key={r.month}
                          className={`${num} ${bg}`}
                          title={l.key === 'fin' ? finTip(r) : l.key === 'chi' ? chiTip(r) : l.key === 'rate' ? rateMixText(st.rates, r.month) || undefined : undefined}
                        >
                          {l.kind === 'rate' ? (Number.isNaN(v) ? <span className="text-rose-600">chưa có</span> : fmtRate(v)) : <Num n={v} zero={l.kind === 'sub' ? '' : '0'} />}
                        </td>
                      );
                    })}
                    {pending.map((m) => (
                      <td key={m} className={`${num} bg-slate-100 text-slate-400`} title={pendingTip}>
                        —
                      </td>
                    ))}
                    <td className={`${num} border-r-0 ${bg}`}>{t === null ? '' : <Num n={t} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};

// ==========================================================================
// Tab 3 — Lãi suất (CFO) + phương án + đối chiếu hình minh họa
// ==========================================================================
/** Số liệu hình minh họa trong yêu cầu (đơn vị tuỳ ý): 23 kỳ, lãi suất 1% → 2% (kỳ 5–8) → 1%. */
const SAMPLE_THU = [10, 5, 5, 2, 10];
const SAMPLE_CHI = [5, 12, 15, 10, 5];
const SAMPLE_RATE = (i: number) => (i >= 4 && i <= 7 ? 2 : 1);
const SAMPLE_N = 12;

const RateTab: React.FC<{ role: FinRole; flash: Flash }> = ({ role, flash }) => {
  const st = useFinCost();
  const canEdit = finCan(st, role, 'editRate');
  const [edit, setEdit] = useState<{ from: string; rate?: number; note?: string } | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [year, setYear] = useState(currentMonth().slice(0, 4));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const sorted = [...st.rates].sort((a, b) => a.from.localeCompare(b.from));
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;

  const sample = computeFlow(
    Array.from({ length: SAMPLE_N }, (_, i) => ({ month: String(i + 1), thu: SAMPLE_THU[i] || 0, sx: SAMPLE_CHI[i] || 0, kd: 0, vh: 0, mgmt: 0, rate: SAMPLE_RATE(i) })),
    (n) => Math.round(n * 10_000) / 10_000,
  );
  const d = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 4 });

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {edit && (
          <RateModal
            key="rate-modal"
            init={edit}
            onClose={() => setEdit(null)}
            onSave={(from, rate, note, reason) => {
              const past = pastMonthsOf(st.rates, from);
              const err = saveRate(from, rate, note, role, reason);
              if (!err) {
                setEdit(null);
                flash(
                  past && reason.trim()
                    ? `Đã lưu lãi suất ${fmtRate(rate)}/tháng từ ${fmtDate(from)} — đã tính lại CP tài chính ${fmtMonth(past[0])}–${fmtMonth(past[1])}, ghi nhật ký kèm lý do.`
                    : `Đã lưu lãi suất ${fmtRate(rate)}/tháng từ ${fmtDate(from)} — các ngày trước giữ nguyên.`,
                );
              }
              return err;
            }}
          />
        )}
        {del && (
          <RemoveRateModal
            key="rate-del"
            from={del}
            onClose={() => setDel(null)}
            onConfirm={(reason) => {
              const err = removeRate(del, role, reason);
              if (!err) {
                setDel(null);
                flash(`Đã xoá mốc lãi suất từ ${fmtDate(del)} — các ngày đó áp mốc liền trước.`);
              }
              return err;
            }}
          />
        )}
      </AnimatePresence>

      <Panel collapsible
        title="Lãi suất theo mốc hiệu lực"
        icon={Percent}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} disabled={!canEdit} title={canEdit ? undefined : finDenyMsg(role, 'editRate')} onClick={() => setEdit({ from: today() })} data-testid="fin-rate-add">
            Thay đổi lãi suất
          </Btn>
        }
        footer="Lãi suất áp từ ngày hiệu lực đến trước mốc kế tiếp — các ngày trước không tính lại. CP tài chính tính theo tháng: tháng có mốc đổi giữa tháng dùng lãi suất bình quân theo số ngày áp từng mức. Thêm / sửa / xoá mốc có hiệu lực ở tháng đã qua thì CP tài chính các tháng đó được tính lại: bắt buộc nhập lý do, nhật ký ghi các tháng tính lại."
      >
        <table className={erp.table} data-testid="fin-rate-table">
          <thead>
            <tr>
              {['Hiệu lực từ', 'Đến', 'Lãi suất (%/tháng)', '≈ %/năm', 'Ghi chú', 'Người nhập', 'Thời điểm', ''].map((h, i) => (
                <th key={i} className={`${th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 7 ? 'border-r-0' : ''} ${i === 2 || i === 3 ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => {
              const next = sorted[i + 1];
              const active = r.from <= today() && (!next || next.from > today());
              return (
                <tr key={r.from} className={active ? 'bg-emerald-50/60' : ''}>
                  <td className={`${td} border-l-0 font-semibold`}>
                    {fmtDate(r.from)} {active && <span className="ml-1 text-[10.5px] font-semibold text-emerald-700">đang áp dụng</span>}
                  </td>
                  <td className={`${td} text-slate-600`}>{next ? fmtDate(addDay(next.from, -1)) : 'nay'}</td>
                  <td className={`${num} font-semibold`}>{fmtRate(r.rate)}</td>
                  <td className={`${num} text-slate-500`}>{fmtRate(Math.round(r.rate * 12 * 10_000) / 10_000)}</td>
                  <td className={`${td} text-slate-600 max-w-[280px] truncate`} title={r.note}>
                    {r.note}
                  </td>
                  <td className={`${td} text-slate-600`}>{r.by}</td>
                  <td className={`${td} text-slate-600`}>{dmyhm(r.at)}</td>
                  <td className={`${td} border-r-0`}>
                    {canEdit && (
                      <span className="flex gap-2">
                        <button type="button" onClick={() => setEdit({ from: r.from, rate: r.rate, note: r.note })} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1f5fa8] hover:underline cursor-pointer">
                          <PenLine size={12} /> Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setDel(r.from)}
                          data-testid={`fin-rate-del-${r.from}`}
                          className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          <Trash2 size={12} /> Xoá
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!sorted.length && (
              <tr>
                <td colSpan={8} className={`${erp.td} border-x-0 text-center text-rose-600 py-6`}>
                  Chưa có mốc lãi suất — CP tài chính đang = 0 ở mọi tháng.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>

      <Panel collapsible
        title={`Lãi suất áp dụng theo tháng — năm ${year}`}
        icon={Calculator}
        noPad
        actions={
          <select value={year} onChange={(e) => setYear(e.target.value)} className={`${erp.input} w-auto h-7 text-[12px]`}>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        }
      >
        <table className={erp.table}>
          <thead>
            <tr>
              {months.map((m) => (
                <th key={m} className={`${th} text-center border-t-0`}>
                  T{m.slice(5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {months.map((m) => {
                const r = rateAt(st.rates, m);
                return (
                  <td key={m} className={`${num} text-center ${st.rates.some((x) => x.from.startsWith(m)) ? 'bg-amber-50 font-semibold' : ''}`} title={rateMixText(st.rates, m) || undefined}>
                    {r === null ? <span className="text-rose-600">—</span> : fmtRate(r)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </Panel>

      <Panel collapsible
        title="Ví dụ tính CP tài chính (số liệu hình minh họa)"
        icon={Check}
        noPad
        footer="Thu / chi phát sinh / lãi suất lấy từ hình minh họa (12 kỳ đầu). Dòng tiền chi gồm CP tài chính của chính kỳ đó — rê chuột ô Dòng tiền chi để xem phần chi phí phát sinh."
      >
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="fin-sample">
            <thead>
              <tr>
                <th className={`${th} text-left border-t-0 border-l-0 min-w-[260px]`}>Chỉ tiêu</th>
                {sample.map((r) => (
                  <th key={r.month} className={`${th} text-right border-t-0`}>
                    Kỳ {r.month}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Dòng tiền thu', (r: FlowRow) => r.thu, ''],
                  ['Dòng tiền chi (gồm CP tài chính)', (r: FlowRow) => r.chi, ''],
                  ['Luỹ kế dòng tiền kỳ trước', (r: FlowRow) => r.open, 'bg-[#f8d9c4]'],
                  ['Chênh lệch kỳ này', (r: FlowRow) => r.diff, ''],
                  ['Luỹ kế dòng tiền cuối kỳ này', (r: FlowRow) => r.close, 'bg-[#f8d9c4]'],
                  ['Chi phí tài chính', (r: FlowRow) => r.fin, 'bg-amber-50'],
                  ['Lãi suất', (r: FlowRow) => r.rate ?? 0, ''],
                ] as [string, (r: FlowRow) => number, string][]
              ).map(([label, f, bg]) => (
                <tr key={label} className={bg}>
                  <td className={`${td} border-l-0 font-semibold`}>{label}</td>
                  {sample.map((r) => (
                    <td
                      key={r.month}
                      className={`${num} ${f(r) < 0 ? 'text-rose-600' : ''}`}
                      title={label.startsWith('Dòng tiền chi') ? `Chi phí phát sinh ${d(r.chi - r.fin)} + CP tài chính ${d(r.fin)}` : undefined}
                    >
                      {label === 'Lãi suất' ? `${f(r)}%` : d(f(r))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel collapsible title="Nhật ký thay đổi lãi suất" icon={History} noPad>
        <table className={erp.table}>
          <tbody>
            {st.logs.map((l, i) => (
              <tr key={i}>
                <td className={`${td} border-l-0 text-slate-500 w-[150px]`}>{dmyhm(l.at)}</td>
                <td className={`${td} w-[80px]`}>{l.by}</td>
                <td className={`${td} font-semibold w-[160px]`}>{l.action}</td>
                <td className={`${erp.td} border-r-0 text-slate-600`}>{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
};

const RateModal: React.FC<{ init: { from: string; rate?: number; note?: string }; onClose: () => void; onSave: (from: string, rate: number, note: string, reason: string) => string | null }> = ({
  init,
  onClose,
  onSave,
}) => {
  const st = useFinCost();
  const [from, setFrom] = useState(init.from);
  const [text, setText] = useState(init.rate !== undefined ? String(init.rate) : '');
  const [note, setNote] = useState(init.note || '');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [reasonErr, setReasonErr] = useState('');
  const editing = init.rate !== undefined;
  const prev = rateOn(st.rates.filter((x) => x.from !== from), from);
  const next = [...st.rates].sort((a, b) => a.from.localeCompare(b.from)).find((x) => x.from > from);
  const v = Number(text.replace(',', '.'));
  const past = editing && init.rate === v ? null : pastMonthsOf(st.rates, from);
  /** Mốc giữa tháng ⇒ lãi suất tháng đó bình quân theo ngày. */
  const mix = from && !from.endsWith('-01') && text.trim() && !Number.isNaN(v) ? rateMixText([...st.rates.filter((x) => x.from !== from), { from, rate: v, note: '', by: 'CFO', at: '' }], from.slice(0, 7)) : '';
  const save = () => {
    if (!text.trim() || Number.isNaN(v)) return setErr('Nhập lãi suất (%/tháng), VD 0.75.');
    if (past && !reason.trim()) return setReasonErr('Bắt buộc nhập lý do khi thay đổi ảnh hưởng kỳ đã qua.');
    const e = onSave(from, v, note, past ? reason : '');
    if (e) setErr(e);
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onClick={onClose}>
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 12, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-300 rounded-[4px] shadow-xl overflow-hidden text-[13px]"
      >
        <header className="flex items-center justify-between px-4 h-10 bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300">
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">{editing ? `Sửa mốc lãi suất từ ${fmtDate(init.from)}` : 'Thay đổi lãi suất'}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">
          <FormRow label="Hiệu lực từ ngày" required>
            <input type="date" value={from} disabled={editing} onChange={(e) => (setFrom(e.target.value), setErr(''))} className={`${erp.inputFull} disabled:bg-slate-100`} data-testid="fin-rate-from" />
          </FormRow>
          <FormRow label="Lãi suất (%/tháng)" required error={err} hint={text && !Number.isNaN(Number(text)) ? `≈ ${fmtRate(Math.round(Number(text) * 12 * 10_000) / 10_000)}/năm` : 'VD: 0.75 = 0.75%/tháng'}>
            <input
              autoFocus
              value={text}
              onChange={(e) => (setText(e.target.value.replace(/[^\d.,]/g, '')), setErr(''))}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              inputMode="decimal"
              className={`${erp.inputFull} text-right tabular-nums`}
              data-testid="fin-rate-value"
            />
          </FormRow>
          <FormRow label="Ghi chú" hint="VD: căn cứ thông báo lãi suất của ngân hàng">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
          </FormRow>
          <div className="ml-[158px] px-3 py-2 rounded-[3px] bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600 space-y-0.5">
            <div>
              Trước {fmtDate(from)}: giữ {prev === null ? 'không có lãi suất' : `${fmtRate(prev)}/tháng`} — không tính lại.
            </div>
            <div>
              Từ {fmtDate(from)}
              {next ? ` đến trước ${fmtDate(next.from)} (mốc kế tiếp ${fmtRate(next.rate)})` : ' trở đi'}: áp lãi suất mới.
            </div>
            {mix && (
              <div className="text-[#1f5fa8]" data-testid="fin-rate-mix">
                Đổi giữa tháng ⇒ lãi suất tháng {mix}
              </div>
            )}
            {past && (
              <div className="text-amber-700 font-semibold">
                Ảnh hưởng kỳ đã qua ⇒ CP tài chính {fmtMonth(past[0])}
                {past[1] !== past[0] ? `–${fmtMonth(past[1])}` : ''} sẽ tính lại (kéo theo luỹ kế các tháng sau).
              </div>
            )}
          </div>
          {past && (
            <FormRow label="Lý do điều chỉnh kỳ đã qua" required error={reasonErr} hint="Ghi vào nhật ký thay đổi lãi suất">
              <textarea value={reason} onChange={(e) => (setReason(e.target.value), setReasonErr(''))} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="fin-rate-reason" />
            </FormRow>
          )}
        </div>
        <footer className="flex justify-end gap-1.5 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Check} onClick={save} data-testid="fin-rate-save">
            Lưu lãi suất
          </Btn>
        </footer>
      </motion.div>
    </motion.div>
  );
};

const RemoveRateModal: React.FC<{ from: string; onClose: () => void; onConfirm: (reason: string) => string | null }> = ({ from, onClose, onConfirm }) => {
  const st = useFinCost();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const old = st.rates.find((x) => x.from === from);
  const prev = rateOn(st.rates.filter((x) => x.from !== from), from);
  const past = pastMonthsOf(st.rates, from);
  const ok = () => {
    if (past && !reason.trim()) return setErr('Bắt buộc nhập lý do khi xoá mốc đã áp dụng cho kỳ đã qua.');
    const e = onConfirm(reason);
    if (e) setErr(e);
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onClick={onClose}>
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 12, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-300 rounded-[4px] shadow-xl overflow-hidden text-[13px]"
      >
        <header className="flex items-center justify-between px-4 h-10 bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300">
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">Xoá mốc lãi suất từ {fmtDate(from)}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">
          <div className="px-3 py-2 rounded-[3px] bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600 space-y-0.5">
            <div>
              Mốc {fmtRate(old?.rate ?? 0)}/tháng bị xoá — các ngày của mốc này chuyển sang {prev === null ? 'không có lãi suất (CP tài chính = 0)' : `${fmtRate(prev)}/tháng của mốc liền trước`}.
            </div>
            {past ? (
              <div className="text-amber-700 font-semibold">
                Ảnh hưởng kỳ đã qua ⇒ CP tài chính {fmtMonth(past[0])}
                {past[1] !== past[0] ? `–${fmtMonth(past[1])}` : ''} sẽ tính lại.
              </div>
            ) : (
              <div>Mốc chưa đến tháng hiệu lực — không tính lại kỳ nào.</div>
            )}
          </div>
          {past && (
            <FormRow label="Lý do xoá" required error={err} hint="Ghi vào nhật ký thay đổi lãi suất">
              <textarea autoFocus value={reason} onChange={(e) => (setReason(e.target.value), setErr(''))} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="fin-rate-del-reason" />
            </FormRow>
          )}
          {!past && err && <p className="text-[12px] text-rose-600">{err}</p>}
        </div>
        <footer className="flex justify-end gap-1.5 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="danger" icon={Trash2} onClick={ok} data-testid="fin-rate-del-confirm">
            Xoá mốc
          </Btn>
        </footer>
      </motion.div>
    </motion.div>
  );
};

// ==========================================================================
// Tab 4 — Phân quyền
// ==========================================================================
const PermTab: React.FC<{ role: FinRole; flash: Flash }> = ({ role, flash }) => {
  const st = useFinCost();
  const th = `${erp.th} whitespace-nowrap`;
  const changed = FIN_ROLES.some((r) => [...st.perms[r]].sort().join() !== [...DEFAULT_FIN_PERMS[r]].sort().join());
  return (
    <div className="space-y-3">
      <Panel collapsible
        title="Phân quyền — CP tài chính"
        icon={ShieldCheck}
        noPad
        actions={
          <Btn icon={RotateCcw} disabled={!changed} onClick={() => (resetFinPerms(), flash('Đã khôi phục phân quyền mặc định.'))}>
            Khôi phục mặc định
          </Btn>
        }
        footer={
          <>
            Tick có hiệu lực ngay trên các tab (prototype không lưu khi tải lại trang). Vai trò đang thử: <b>{role}</b>. Hệ thống thật cấp ở Quản trị › Vai trò, nhóm quyền "CP tài chính".
          </>
        }
      >
        <table className={erp.table} data-testid="fin-perm-matrix">
          <thead>
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0`}>Quyền</th>
              <th className={`${th} text-left border-t-0`}>Permission (đề xuất)</th>
              {FIN_ROLES.map((r) => (
                <th key={r} className={`${th} text-center border-t-0 w-[96px] ${r === role ? 'bg-[#dbe8f7]' : ''}`}>
                  {r === 'GĐK' ? `GĐK (${FIN_GDK_DIVISION})` : r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIN_PERMS.map((perm) => (
              <tr key={perm.key} className="hover:bg-[#f5f9fd]">
                <td className={`${erp.td} border-l-0`}>
                  <div className="font-semibold text-slate-700">{perm.label}</div>
                  <div className="text-[11px] text-slate-500">{perm.desc}</div>
                </td>
                <td className={`${erp.td} font-mono text-[11px] text-slate-600 whitespace-nowrap`}>{perm.code}</td>
                {FIN_ROLES.map((r) => (
                  <td key={r} className={`${erp.td} text-center ${r === role ? 'bg-[#f0f6fd]' : ''}`}>
                    <input
                      type="checkbox"
                      checked={st.perms[r].includes(perm.key as FinPerm)}
                      onChange={(e) => setFinPerm(r, perm.key as FinPerm, e.target.checked)}
                      className="w-4 h-4 accent-[#1f5fa8] cursor-pointer"
                      data-testid={`fin-perm-${r}-${perm.key}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel collapsible title="Quy tắc áp quyền" icon={Info}>
        <ul className="list-disc pl-5 space-y-1 text-[12px] text-slate-600">
          <li>Không có quyền Xem nào ⇒ không thấy menu, vào thẳng link bị chặn.</li>
          <li>Chỉ có Xem (khối phụ trách) ⇒ bộ lọc Khối khoá về khối mình, danh sách dự án ở tab Chi tiết chỉ gồm dự án của khối.</li>
          <li>Số liệu đầu vào (thu, chi, CP quản lý phân bổ) đọc từ màn nguồn — màn này không sửa được, chỉ lãi suất là nhập tay.</li>
          <li>Mọi thay đổi lãi suất ghi nhật ký kèm người thực hiện.</li>
        </ul>
      </Panel>
    </div>
  );
};
