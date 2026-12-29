/**
 * FinCostPage — "CP tài chính" (Quản trị dự án & Tài chính).
 *
 *  CP tài chính tháng = IF(Luỹ kế dòng tiền cuối kỳ > 0, 0, −Luỹ kế cuối kỳ × Lãi suất tháng), CP tài chính cộng vào Dòng tiền chi cùng tháng — src/business/finCostStore.ts.
 *  Nguồn: Dòng tiền thu ← chỉ tiêu Dòng tiền thu (thực tế) của Báo cáo hiệu quả dự án · Chi phí sản xuất / Chi phí kinh doanh / Chi phí chung ← số thực tế Báo cáo hiệu quả dự án
 *         · CP quản lý phân bổ ← số MM Kế toán import × định mức CFO nhập (tab CP quản lý phân bổ) · Lãi suất ← CFO nhập theo mốc hiệu lực.
 *  6 tab: Chi tiết tính (khối / dự án) · Tiền lãi theo khối (khối × tháng) · Tiền lãi toàn công ty (theo tháng) · Lãi suất (CFO) · CP quản lý phân bổ · Phân quyền.
 *  Giao diện theo Báo cáo hiệu quả dự án (khung ERP: src/components/erp/Erp.tsx).
 */
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, BarChart3, Building2, Calculator, Check, FileDown, History, Info, PenLine, Percent, Plus, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { DIVISIONS, useBusinessProjects } from '../business/BusinessProjectContext';
import { useFinFlows } from '../business/useFinFlows';
import {
  DEFAULT_FIN_PERMS,
  FIN_GDK_DIVISION,
  FIN_PERMS,
  FIN_ROLES,
  FinPerm,
  FinRole,
  FinRate,
  FlowRow,
  addMonth,
  monthRange,
  currentMonth,
  finCan,
  finCanView,
  finDenyMsg,
  finViewDivision,
  fmtMonth,
  fmtRate,
  rateAt,
  pastMonthsOf,
  rateOn,
  removeRate,
  today,
  resetFinPerms,
  saveRate,
  setFinPerm,
  useFinCost,
  isAllocatable,
} from '../business/finCostStore';
import { Btn, ErpTitleBar, FolderTabs, FormRow, InfoCard, InfoLine, Panel, Segmented, SoftPage, TOOLBAR, erp } from './erp/SoftKit';
import { MgmtImportTab } from './FinMgmtImport';

import { DEFAULT_PAGE_SIZE, TablePager } from './erp/Paging';
const CRUMBS = ['Quản trị dự án & Tài chính', 'CP tài chính'];
type FinTab = 'overview' | 'interest' | 'rate' | 'mgmt' | 'perm';
const TAB_LABEL: Record<FinTab, string> = { overview: 'Chi tiết tính', interest: 'Tiền lãi', rate: 'Lãi suất', mgmt: 'CP quản lý phân bổ', perm: 'Phân quyền' };
const ALL = 'Toàn công ty';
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
  <div className={TOOLBAR}>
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

// ==========================================================================
// Page
// ==========================================================================
export const FinCostPage: React.FC = () => {
  const [role, setRole] = useState<FinRole>('CFO');
  const [tab, setTab] = useState<FinTab>('mgmt');
  /** Khối + tháng mở sẵn khi bấm 1 khối ở tab Tiền lãi. */
  const [open, setOpen] = useState<{ division: string; month: string } | undefined>();
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3000);
  };
  const data = useFinData(role);
  const { st } = data;
  const canExport = finCan(st, role, 'export');

  return (
    <SoftPage>
      <ErpTitleBar
        crumbs={CRUMBS}
        title={
          <span className="flex items-baseline gap-2">
            Chi phí tài chính dự án
            <span className="text-[12px] font-semibold text-slate-500">· {TAB_LABEL[tab]}</span>
          </span>
        }
        actions={
          <span className="flex flex-wrap items-center justify-end gap-2">
            <span className="flex items-center gap-2 text-[12px] text-slate-500" title={`Quyền của vai trò ${role}: ${st.perms[role].length ? st.perms[role].map((k) => FIN_PERMS.find((x) => x.key === k)!.label).join(' · ') : 'không có quyền nào'}`} data-testid="fin-role-perms">
              Vai trò thử nghiệm
              <Segmented options={FIN_ROLES.map((r) => ({ key: r, label: r === 'GĐK' ? `GĐK (khối ${FIN_GDK_DIVISION})` : r }))} value={role} onChange={setRole} />
            </span>
          <Btn
            icon={FileDown}
            disabled={!canExport || !finCanView(st, role)}
            title={canExport ? undefined : finDenyMsg(role, 'export')}
            onClick={() => flash('Prototype: xuất Excel CP tài chính (tổng hợp theo dự án + bảng tháng từng dự án).')}
          >
            Xuất Excel
          </Btn>
          </span>
        }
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

      <FolderTabs
        tabs={[
          { key: 'mgmt' as FinTab, label: 'CP quản lý phân bổ', icon: Upload },
          { key: 'overview' as FinTab, label: 'Chi tiết tính', icon: Calculator },
          { key: 'interest' as FinTab, label: 'Tiền lãi', icon: BarChart3 },
          { key: 'rate' as FinTab, label: 'Lãi suất (CFO)', icon: Percent },
          { key: 'perm' as FinTab, label: 'Phân quyền', icon: ShieldCheck },
        ]}
        value={tab}
        onChange={(t) => {
          setOpen(undefined);
          setTab(t);
        }}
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
        <OverviewTab data={data} init={open} />
      ) : tab === 'interest' ? (
        <InterestTab
          data={data}
          onOpen={(division, month) => {
            setOpen({ division, month });
            setTab('overview');
          }}
        />
      ) : tab === 'mgmt' ? (
        <MgmtImportTab role={role} flash={flash} />
      ) : (
        <RateTab role={role} flash={flash} />
      )}
    </SoftPage>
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
      <defs>
        <linearGradient id="fcBarBlue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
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
            <rect x={pad.l + i * bw + bw * 0.18} y={top} width={bw * 0.64} height={h} fill={color || (p.value < 0 ? '#f43f5e' : 'url(#fcBarBlue)')} rx="3">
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

// ==========================================================================
// Tab Chi tiết tính: mỗi dòng 1 khoản theo trình tự tính, mỗi cột 1 tháng.
//  Theo khối: chỉ số chung của khối · Theo dự án: số của dự án đó.
// ==========================================================================
/** Chi phí trong tháng (chưa gồm tiền lãi) · Thiếu (−) / dư (+) vốn trước khi tính lãi. */
const baseOf = (r: FlowRow) => r.sx + r.kd + r.vh + r.mgmt;
const preOf = (r: FlowRow) => r.open + r.thu - baseOf(r);

/** Bảng tháng của nhiều dự án: cộng từng khoản; luỹ kế = Σ luỹ kế cuối kỳ gần nhất của từng dự án (dự án đã dừng giữ luỹ kế cuối). */
const aggFlow = (fls: FlowRow[][], months: string[], rates: FinRate[]): FlowRow[] => {
  const lastClose = (fl: FlowRow[], m: string) => {
    let c = 0;
    for (const r of fl) if (r.month <= m) c = r.close;
    return c;
  };
  return months.map((m) => {
    const rs = fls.map((fl) => fl.find((r) => r.month === m)).filter((r): r is FlowRow => !!r);
    const add = (k: 'thu' | 'sx' | 'kd' | 'vh' | 'mgmt' | 'fin1' | 'fin' | 'chi' | 'diff') => rs.reduce((a, r) => a + r[k], 0);
    return {
      month: m,
      thu: add('thu'),
      sx: add('sx'),
      kd: add('kd'),
      vh: add('vh'),
      mgmt: add('mgmt'),
      rate: rs.find((r) => r.rate !== null)?.rate ?? rateAt(rates, m),
      chi: add('chi'),
      diff: add('diff'),
      fin1: add('fin1'),
      fin: add('fin'),
      open: fls.reduce((a, fl) => a + lastClose(fl, addMonth(m, -1)), 0),
      close: fls.reduce((a, fl) => a + lastClose(fl, m), 0),
    };
  });
};

/** Dòng tiền chi trên bảng gồm chi phí tài chính lần 1; luỹ kế mang sang tháng sau (r.close) đã trừ theo lần 2. */
const chi1Of = (r: FlowRow) => baseOf(r) + r.fin1;
const close1Of = (r: FlowRow) => r.open + r.thu - chi1Of(r);

type StepRow = { key: string; label: string; hint: string; hintMany?: string; v: (r: FlowRow) => number | null; total: 'sum' | 'first' | 'last' | 'none'; kind?: 'main' | 'sub' | 'cum' | 'result' };
const STEP_ROWS: StepRow[] = [
  { key: 'thu', label: 'Dòng tiền thu', hint: 'Báo cáo hiệu quả dự án (Dòng tiền thu thực tế)', v: (r) => r.thu, total: 'sum', kind: 'main' },
  { key: 'chi', label: 'Dòng tiền chi', hint: '= Chi phí sản xuất + Chi phí kinh doanh + Chi phí chung + Chi phí quản lý phân bổ từ tập đoàn + Chi phí tài chính (lần 1)', v: chi1Of, total: 'sum', kind: 'main' },
  { key: 'sx', label: 'Chi phí sản xuất', hint: 'Báo cáo hiệu quả dự án (sổ Chi thực tế)', v: (r) => r.sx, total: 'sum', kind: 'sub' },
  { key: 'kd', label: 'Chi phí kinh doanh', hint: 'Báo cáo hiệu quả dự án (sổ Chi thực tế)', v: (r) => r.kd, total: 'sum', kind: 'sub' },
  { key: 'vh', label: 'Chi phí chung', hint: 'Báo cáo hiệu quả dự án (Chi phí chung sổ + Chi phí vận hành chung phân bổ)', v: (r) => r.vh, total: 'sum', kind: 'sub' },
  { key: 'mgmt', label: 'Chi phí quản lý phân bổ từ tập đoàn', hint: 'Số MM Kế toán import × định mức tháng Nội bộ / Staffing (tab CP quản lý phân bổ)', v: (r) => r.mgmt, total: 'sum', kind: 'sub' },
  { key: 'fin1', label: 'Chi phí tài chính (lần 1)', hint: '= Phần luỹ kế âm khi chưa có lãi × Lãi suất', hintMany: 'Cộng lần 1 của từng dự án (phần luỹ kế âm khi chưa có lãi × Lãi suất)', v: (r) => r.fin1, total: 'sum', kind: 'sub' },
  { key: 'open', label: 'Luỹ kế dòng tiền kỳ trước', hint: 'Luỹ kế sau tính lại của tháng trước mang sang', hintMany: 'Cộng luỹ kế sau tính lại tháng trước của các dự án', v: (r) => r.open, total: 'first', kind: 'cum' },
  { key: 'diff', label: 'Chênh lệch kỳ này', hint: '= Dòng tiền thu − Dòng tiền chi', v: (r) => r.thu - chi1Of(r), total: 'sum' },
  { key: 'close1', label: 'Luỹ kế dòng tiền cuối kỳ này', hint: '= Luỹ kế kỳ trước + Chênh lệch kỳ này', v: close1Of, total: 'last', kind: 'cum' },
  { key: 'fin', label: 'Chi phí tài chính (tính lại lần 2)', hint: '= IF(Luỹ kế cuối kỳ > 0; 0; −Luỹ kế × Lãi suất), tính lại đến khi khớp', hintMany: '= Cộng chi phí tài chính từng dự án (mỗi dự án: IF(Luỹ kế cuối kỳ > 0; 0; −Luỹ kế × Lãi suất), tính lại đến khi khớp)', v: (r) => r.fin, total: 'sum', kind: 'result' },
  { key: 'rate', label: 'Lãi suất (%/tháng)', hint: 'CFO nhập — theo mốc hiệu lực tháng / năm', v: (r) => r.rate, total: 'none' },
  { key: 'close', label: 'Luỹ kế sau tính lại', hint: '= Luỹ kế cuối kỳ này − (Lần 2 − Lần 1), mang sang tháng sau', v: (r) => r.close, total: 'last', kind: 'cum' },
];
const STEP_STYLE: Record<NonNullable<StepRow['kind']> | 'plain', { bg: string; bar: string }> = {
  main: { bg: 'bg-sky-50', bar: '!border-l-sky-400' },
  cum: { bg: 'bg-violet-50', bar: '!border-l-violet-400' },
  result: { bg: 'bg-amber-50', bar: '!border-l-amber-400' },
  sub: { bg: 'bg-white', bar: '!border-l-transparent' },
  plain: { bg: 'bg-white', bar: '!border-l-transparent' },
};
const finStepTip = (r: FlowRow) =>
  r.rate === null ? 'Chưa có lãi suất' : r.fin === 0 ? 'Luỹ kế không âm ⇒ không có chi phí tài chính' : `Lần 1: ${vnd(-preOf(r))} × ${fmtRate(r.rate)} = ${vnd(r.fin1)}\nLần 2: (${vnd(-preOf(r))} + ${vnd(r.fin)}) × ${fmtRate(r.rate)} = ${vnd(r.fin)}`;

/** single = 1 dự án (rê chuột hiện phép tính); nhiều dự án thì chi phí tài chính là số cộng của từng dự án. */
const StepTable: React.FC<{ rows: FlowRow[]; rates: FinRate[]; sumLabel: string; showParts: boolean; single: boolean }> = ({ rows, rates, sumLabel, showParts, single }) => {
  const th = `${erp.th} border-t-0 whitespace-nowrap`;
  const changed = new Set(rates.map((x) => x.from.slice(0, 7)));
  return (
    <div className="overflow-x-auto">
      <table className={erp.table} data-testid="fin-step-table">
        <thead>
          <tr>
            <th className={`${th} text-left border-l-0 sticky left-0 z-[2] min-w-[280px]`}>Chỉ tiêu</th>
            {rows.map((r) => (
              <th key={r.month} className={`${th} text-right`}>
                {changed.has(r.month) && (
                  <span className="text-[#b45309] mr-0.5" title={`Đổi lãi suất từ ${fmtMonth(r.month)}`}>
                    ◆
                  </span>
                )}
                {fmtMonth(r.month)}
              </th>
            ))}
            <th className={`${th} text-right border-r-0 !bg-sky-100`}>{sumLabel}</th>
          </tr>
        </thead>
        <tbody>
          {STEP_ROWS.filter((l) => showParts || l.kind !== 'sub').map((l) => {
            const { bg, bar } = STEP_STYLE[l.kind ?? 'plain'];
            const sub = l.kind === 'sub';
            const bold = l.kind && !sub ? 'font-bold' : '';
            const num = `${erp.td} ${erp.num} whitespace-nowrap ${bg} ${bold}`;
            const total = l.total === 'none' ? null : l.total === 'sum' ? rows.reduce((t, r) => t + (l.v(r) || 0), 0) : l.v(rows[l.total === 'first' ? 0 : rows.length - 1]) || 0;
            // Khoản chi = 0 để trống cho dễ nhìn
            const cell = (n: number) => (sub && !n ? '' : <Num n={n} />);
            return (
              <tr key={l.key} data-testid={`fin-step-${l.key}`}>
                <td className={`${erp.td} sticky left-0 z-[1] border-l-4 ${bar} ${bg} ${sub ? 'pl-7' : ''}`}>
                  <div className={`${bold} text-slate-800 whitespace-nowrap`}>
                    {sub && <span className="inline-block w-1.5 h-1.5 rounded-full bg-sky-400 mr-1.5 align-middle" />}
                    {l.label}
                  </div>
                  <div className="text-[11px] font-normal leading-snug text-slate-500 max-w-[270px]">{(!single && l.hintMany) || l.hint}</div>
                </td>
                {rows.map((r) => {
                  const v = l.v(r);
                  return (
                    <td key={r.month} className={num} title={single && (l.key === 'fin' || l.key === 'fin1') ? finStepTip(r) : undefined}>
                      {l.key === 'rate' ? v === null ? <span className="text-rose-600">chưa có</span> : fmtRate(v) : cell(v || 0)}
                    </td>
                  );
                })}
                <td className={`${num} border-r-0 ${bold ? '' : 'font-semibold'}`}>{total === null ? '' : cell(total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

type ViewMode = 'division' | 'project';
const OverviewTab: React.FC<{ data: FinData; init?: { division: string; month: string } }> = ({ data, init }) => {
  const { st, scoped, flows, to, now, ownDiv } = data;
  const withFlow = useMemo(() => scoped.filter((p) => (flows.get(p.id) || []).length), [scoped, flows]);
  const divs = DIVISIONS.filter((d) => withFlow.some((p) => p.division === d));
  const [mode, setMode] = useState<ViewMode>('division');
  const [divPick, setDivPick] = useState(init?.division ?? 'all');
  const division = ownDiv ?? (divs.includes(divPick) ? divPick : 'all'); // GĐK khoá khối phụ trách
  const [projectId, setProjectId] = useState('');
  const [yearPick, setYear] = useState((init?.month || to || now).slice(0, 4));
  const [showParts, setShowParts] = useState(true);
  if (!withFlow.length) return <NoFlow />;

  const p = withFlow.find((x) => x.id === projectId) || withFlow.find((x) => flows.get(x.id)!.some((r) => r.fin > 0)) || withFlow[0];
  // Theo khối: cộng mọi dự án của khối, không liệt kê từng dự án
  const picked = mode === 'project' ? [p] : withFlow.filter((x) => division === 'all' || x.division === division);
  const all = [...new Set<string>(picked.flatMap((x) => flows.get(x.id)!.map((r) => r.month)))].sort();
  const years = [...new Set<string>(all.map((m) => m.slice(0, 4)))].reverse();
  const year = yearPick === 'all' || years.includes(yearPick) ? yearPick : years[0];
  const inYear = all.filter((m) => year === 'all' || m.startsWith(year));
  const rows = aggFlow(picked.map((x) => flows.get(x.id)!), monthRange(inYear[0], inYear[inYear.length - 1]), st.rates);
  const scopeText = mode === 'project' ? `${p.masterCode} — ${p.name}` : division === 'all' ? ALL : `Khối ${division}`;

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showParts} onChange={(e) => setShowParts(e.target.checked)} data-testid="fin-show-parts" /> Hiện từng khoản chi phí
          </label>
        }
      >
        <FilterCell label="Xem theo">
          <span data-testid="fin-mode">
            <Segmented
              options={[
                { key: 'division' as const, label: 'Khối' },
                { key: 'project' as const, label: 'Dự án' },
              ]}
              value={mode}
              onChange={setMode}
            />
          </span>
        </FilterCell>
        {mode === 'division' ? (
          <>
            <FilterCell label="Khối">
              <select value={division} disabled={!!ownDiv} onChange={(e) => setDivPick(e.target.value)} className={`${erp.input} w-auto disabled:bg-slate-100`} data-testid="fin-khoi">
                {!ownDiv && <option value="all">Toàn công ty</option>}
                {divs.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </FilterCell>
          </>
        ) : (
          <>
            <FilterCell label="Dự án" className="flex-1 min-w-[260px] max-w-[460px]">
              <select value={p.id} onChange={(e) => setProjectId(e.target.value)} className={`${erp.input} w-full min-w-0`} data-testid="fin-project">
                {divs.map((d) => (
                  <optgroup key={d} label={`Khối ${d}`}>
                    {withFlow
                      .filter((x) => x.division === d)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.masterCode} — {x.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </FilterCell>
          </>
        )}
            <FilterCell label="Kỳ">
              <select value={year} onChange={(e) => setYear(e.target.value)} className={`${erp.input} w-auto`} data-testid="fin-period">
                {years.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
                <option value="all">Cả giai đoạn</option>
              </select>
            </FilterCell>
      </FilterBar>

      <Panel collapsible title={`Bảng tính chi phí tài chính theo tháng — ${scopeText}`} icon={Calculator} noPad footer="ĐVT: VNĐ · ◆ = tháng đổi lãi suất">
        <StepTable rows={rows} rates={st.rates} sumLabel={year === 'all' ? 'Cả giai đoạn' : `Năm ${year}`} showParts={showParts} single={mode === 'project'} />
      </Panel>
    </div>
  );
};

// ==========================================================================
// Tab 2, 3 — Tiền lãi (CP tài chính) theo khối / toàn công ty qua từng tháng
// ==========================================================================
/** Tháng của kỳ đang chọn + dự án có dòng tiền — dùng chung 2 tab tiền lãi. */
const useInterest = ({ st, scoped, flows, to, now }: FinData) => {
  const withFlow = scoped.filter((p) => (flows.get(p.id) || []).length);
  const all = [...new Set(withFlow.flatMap((p) => flows.get(p.id)!.map((r) => r.month)))].sort();
  const years = [...new Set(all.map((m) => m.slice(0, 4)))].reverse();
  const [pick, setPeriod] = useState<string>((to || now).slice(0, 4));
  const period = pick === 'all' || years.includes(pick) ? pick : years[0] || 'all';
  const inPeriod = (m: string) => period === 'all' || m.startsWith(period);
  const ms = all.filter(inPeriod);
  const months = ms.length ? monthRange(ms[0], ms[ms.length - 1]) : [];
  const pending = to && months.length ? monthRange(addMonth(to, 1), now).filter(inPeriod) : [];
  const divs = DIVISIONS.filter((d) => withFlow.some((p) => p.division === d));
  const rowsOf = (d?: string) => aggFlow(withFlow.filter((p) => !d || p.division === d).map((p) => flows.get(p.id)!), months, st.rates);
  return { years, period, setPeriod, months, pending, divs, rowsOf, periodText: period === 'all' ? 'Cả giai đoạn' : `Năm ${period}`, pendingTip: `Chưa chốt số thực tế (số thực tế đến ${fmtMonth(to)}) — chưa tính tiền lãi` };
};
const PendingBadge = () => <span className="inline-block px-1.5 rounded-full border border-amber-200 bg-amber-50 text-[10px] font-normal text-amber-700">chưa chốt số</span>;
const NoFlow = () => <p className="text-[12px] text-slate-500">Chưa có dự án phát sinh dòng tiền trong phạm vi xem.</p>;

type Interest = ReturnType<typeof useInterest>;
type OnOpen = (division: string, month: string) => void;
/** Tab Tiền lãi: chọn xem Toàn công ty (mặc định) / Theo khối, dùng chung ô Kỳ. Chỉ có quyền khối phụ trách ⇒ chỉ xem Theo khối. */
const InterestTab: React.FC<{ data: FinData; onOpen: OnOpen }> = ({ data, onOpen }) => {
  const it = useInterest(data);
  const [viewPick, setView] = useState<'division' | 'company'>('company');
  const view = data.ownDiv ? 'division' : viewPick;
  if (!it.months.length) return <NoFlow />;
  return (
    <div className="space-y-3">
      <FilterBar>
        {!data.ownDiv && (
          <FilterCell label="Xem theo">
            <span data-testid="fin-int-view">
              <Segmented
                options={[
                  { key: 'company' as const, label: 'Toàn công ty' },
                  { key: 'division' as const, label: 'Khối' },
                ]}
                value={view}
                onChange={setView}
              />
            </span>
          </FilterCell>
        )}
        <FilterCell label="Kỳ">
          <select value={it.period} onChange={(e) => it.setPeriod(e.target.value)} className={`${erp.input} w-auto`} data-testid="fin-int-period">
            <option value="all">Cả giai đoạn</option>
            {it.years.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>
        </FilterCell>
      </FilterBar>
      {view === 'division' ? <DivisionInterest it={it} showTotal={!data.ownDiv} onOpen={onOpen} /> : <CompanyInterest it={it} />}
    </div>
  );
};

/**
 * Biểu đồ tiền lãi theo khối (triệu đồng), 2 ô chọn trên tiêu đề:
 *  Tất cả khối ⇒ mỗi khối 1 cột trong tháng đang chọn (mặc định tháng mới nhất có số) hoặc cả kỳ · Chọn 1 khối ⇒ mỗi tháng 1 cột.
 */
const DivisionChart: React.FC<{ it: Interest; lines: { d: string; fin: number[] }[]; onOpen: OnOpen }> = ({ it, lines, onOpen }) => {
  const [divPick, setDiv] = useState('all');
  const [monthPick, setMonth] = useState('');
  const last = it.months[it.months.length - 1];
  const one = lines.length === 1 ? lines[0] : lines.find((l) => l.d === divPick);
  const month = monthPick === 'all' || it.months.includes(monthPick) ? monthPick : last;
  const mi = it.months.indexOf(month);
  const bars = one
    ? it.months.map((m, i) => ({ key: m, label: `T${m.slice(5)}/${m.slice(2, 4)}`, name: `${one.d} — ${fmtMonth(m)}`, v: one.fin[i], open: () => onOpen(one.d, m) }))
    : lines.map(({ d, fin }) => ({ key: d, label: d, name: d, v: mi < 0 ? fin.reduce((t, x) => t + x, 0) : fin[mi], open: () => onOpen(d, mi < 0 ? last : month) }));
  const max = Math.max(1, ...bars.map((b) => b.v));
  const sel = `${erp.input} w-auto`;
  return (
    <Panel
      collapsible
      title={one ? `Tiền lãi khối ${one.d} theo tháng — ${it.periodText}` : `Tiền lãi các khối — ${mi < 0 ? it.periodText : `Tháng ${fmtMonth(month)}`}`}
      icon={BarChart3}
      actions={
        <span className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
          {!one && (
            <label className="flex items-center gap-1.5">
              Tháng
              <select value={month} onChange={(e) => setMonth(e.target.value)} className={sel} data-testid="fin-int-month">
                {[...it.months].reverse().map((m) => (
                  <option key={m} value={m}>
                    {fmtMonth(m)}
                  </option>
                ))}
                <option value="all">{it.periodText}</option>
              </select>
            </label>
          )}
          {lines.length > 1 && (
            <label className="flex items-center gap-1.5">
              Khối
              <select value={one ? one.d : 'all'} onChange={(e) => setDiv(e.target.value)} className={sel} data-testid="fin-int-div">
                <option value="all">Tất cả khối</option>
                {lines.map(({ d }) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          )}
          <span className="text-slate-500">Triệu đồng</span>
        </span>
      }
    >
      <div className="overflow-x-auto">
        <div className="flex justify-around gap-3" style={{ minWidth: bars.length * 48 }} data-testid="fin-int-bars">
          {bars.map((b) => (
            <button key={b.key} type="button" onClick={b.open} title={`${b.name}: ${vnd(b.v)} — bấm để mở Chi tiết tính`} data-testid={`fin-int-bar-${b.key}`} className="group w-full max-w-[84px] cursor-pointer">
              <span className="h-[210px] flex flex-col items-center justify-end border-b border-slate-300">
                <span className="text-[12.5px] font-bold text-slate-800 mb-1 tabular-nums">{(b.v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
                <span className="w-full rounded-t-[6px] bg-[#3b82f6] group-hover:brightness-110" style={{ height: b.v > 0 ? Math.max(2, (b.v / max) * 180) : 0 }} />
              </span>
              <span className="block pt-1.5 text-center text-[12.5px] font-bold text-slate-700 whitespace-nowrap">{b.label}</span>
            </button>
          ))}
        </div>
      </div>
    </Panel>
  );
};

const DivisionInterest: React.FC<{ it: Interest; showTotal: boolean; onOpen: OnOpen }> = ({ it, showTotal, onOpen }) => {
  const lines = it.divs.map((d) => ({ d, fin: it.rowsOf(d).map((r) => r.fin) }));
  const total = it.rowsOf().map((r) => r.fin);
  const add = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
  const th = `${erp.th} whitespace-nowrap border-t-0`;
  const num = `${erp.td} whitespace-nowrap ${erp.num}`;
  const cells = (xs: number[], bg: string, d: string) => (
    <>
      {xs.map((x, i) => (
        <td key={it.months[i]} className={`${num} ${bg}`}>
          <button type="button" onClick={() => onOpen(d, it.months[i])} className="hover:underline cursor-pointer" title="Xem cách tính" data-testid={`fin-int-cell-${d}-${it.months[i]}`}>
            <Num n={x} />
          </button>
        </td>
      ))}
      {it.pending.map((m) => (
        <td key={m} className={`${erp.td} ${bg} text-center text-slate-300`} title={it.pendingTip}>
          —
        </td>
      ))}
      <td className={`${num} ${bg} font-semibold border-l-2 !border-l-sky-300 border-r-0`}>
        <Num n={add(xs)} />
      </td>
    </>
  );
  return (
    <div className="space-y-3">
      <DivisionChart it={it} lines={lines} onOpen={onOpen} />
      <Panel collapsible title={`Tiền lãi theo khối qua từng tháng — ${it.periodText}`} icon={Building2} noPad footer="ĐVT: VNĐ · Bấm vào số để xem cách tính">
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="fin-int-division">
            <thead>
              <tr>
                <th className={`${th} text-left border-l-0 sticky left-0 z-[2] min-w-[120px]`}>Khối</th>
                {it.months.map((m) => (
                  <th key={m} className={`${th} text-right min-w-[88px]`}>
                    {fmtMonth(m)}
                  </th>
                ))}
                {it.pending.map((m) => (
                  <th key={m} className={`${th} text-center min-w-[84px] !px-1 !bg-slate-50 !text-slate-400 !font-medium`} title={it.pendingTip}>
                    {fmtMonth(m)}
                    <div className="mt-0.5">
                      <PendingBadge />
                    </div>
                  </th>
                ))}
                <th className={`${th} text-right min-w-[104px] !bg-sky-100 border-l-2 !border-l-sky-300 border-r-0`}>{it.periodText}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map(({ d, fin }) => (
                <tr key={d}>
                  <td className={`${erp.td} whitespace-nowrap border-l-0 sticky left-0 z-[1] bg-white font-semibold`}>
                    <button type="button" onClick={() => onOpen(d, it.months[it.months.length - 1])} className="text-[#1f5fa8] hover:underline cursor-pointer" title={`Mở Chi tiết tính của khối ${d}`} data-testid={`fin-int-open-${d}`}>
                      {d}
                    </button>
                  </td>
                  {cells(fin, 'bg-white', d)}
                </tr>
              ))}
              {showTotal && (
                <tr className="font-semibold" data-testid="fin-int-total">
                  <td className={`${erp.td} whitespace-nowrap border-l-0 sticky left-0 z-[1] bg-amber-50`}>Toàn công ty</td>
                  {cells(total, 'bg-amber-50', 'all')}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};

const CompanyInterest: React.FC<{ it: Interest }> = ({ it }) => {
  let acc = 0;
  const rows = it.rowsOf().map((r) => ({ r, acc: (acc += r.fin) }));
  const last = rows[rows.length - 1];
  const th = `${erp.th} whitespace-nowrap border-t-0`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  return (
    <div className="space-y-3">
      <Panel collapsible title={`Tiền lãi toàn công ty theo tháng — ${it.periodText}`} icon={BarChart3}>
        <BarChart points={rows.map(({ r }) => ({ label: rows.length > 18 ? r.month.slice(5) : `T${r.month.slice(5)}/${r.month.slice(2, 4)}`, value: r.fin, title: `${fmtMonth(r.month)}: tiền lãi ${vnd(r.fin)}` }))} height={180} />
      </Panel>
      <Panel collapsible title="Bảng tiền lãi toàn công ty qua từng tháng" icon={Calculator} noPad footer="ĐVT: VNĐ · Cộng tiền lãi của từng dự án">
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="fin-int-company">
            <thead>
              <tr>
                {['Tháng', 'Luỹ kế dòng tiền cuối kỳ', 'Lãi suất (%/tháng)', 'Tiền lãi', 'Tiền lãi cộng dồn trong kỳ'].map((h, i) => (
                  <th key={h} className={`${th} ${i ? 'text-right' : 'text-left border-l-0'} ${i === 4 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ r, acc: a }) => (
                <tr key={r.month}>
                  <td className={`${td} border-l-0 font-semibold`}>{fmtMonth(r.month)}</td>
                  <td className={num}>
                    <Num n={r.close} />
                  </td>
                  <td className={num}>{r.rate === null ? <span className="text-rose-600">chưa có</span> : fmtRate(r.rate)}</td>
                  <td className={`${num} font-semibold`}>
                    <Num n={r.fin} />
                  </td>
                  <td className={`${num} border-r-0`}>
                    <Num n={a} />
                  </td>
                </tr>
              ))}
              {it.pending.map((m) => (
                <tr key={m} title={it.pendingTip}>
                  <td className={`${td} border-l-0 text-slate-400`}>
                    {fmtMonth(m)} <PendingBadge />
                  </td>
                  {[0, 1, 2, 3].map((i) => (
                    <td key={i} className={`${num} text-slate-300 ${i === 3 ? 'border-r-0' : ''}`}>
                      —
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="font-semibold" data-testid="fin-int-company-total">
                <td className={`${td} border-l-0 bg-amber-50`}>{it.periodText}</td>
                <td className={`${num} bg-amber-50`}>
                  <Num n={last.r.close} />
                </td>
                <td className={`${num} bg-amber-50`} />
                <td className={`${num} bg-amber-50`}>
                  <Num n={last.acc} />
                </td>
                <td className={`${num} bg-amber-50 border-r-0`}>
                  <Num n={last.acc} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};

// ==========================================================================
// Tab 4 — Lãi suất (CFO): mốc hiệu lực theo tháng / năm + nhật ký
// ==========================================================================
/** Phân trang theo quy tắc chung: 10 / 20 / 50 / 100 dòng mỗi trang, mặc định 10; số dòng tăng ⇒ giữ trang, vượt số trang ⇒ về trang cuối. */
const usePager = (len: number) => {
  const [size, setSizeS] = useState(DEFAULT_PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(len / size));
  const [page, setPage] = useState(0);
  const cur = Math.min(page, pages - 1);
  return { pages, cur, size, start: cur * size, setPage, setSize: (n: number) => (setSizeS(n), setPage(0)) };
};
const Pager: React.FC<{ len: number; pages: number; cur: number; size: number; setPage: (n: number) => void; setSize: (n: number) => void; testid?: string }> = ({ len, pages, cur, size, setPage, setSize, testid }) => (
  <TablePager total={len} page={cur + 1} pages={pages} size={size} start={cur * size} setPage={(p) => setPage(p - 1)} setSize={setSize} testid={testid} className="border-t border-slate-200" />
);

const RateTab: React.FC<{ role: FinRole; flash: Flash }> = ({ role, flash }) => {
  const st = useFinCost();
  const canEdit = finCan(st, role, 'editRate');
  const [edit, setEdit] = useState<{ from: string; rate?: number; note?: string } | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const sorted = [...st.rates].sort((a, b) => a.from.localeCompare(b.from));
  const curNow = rateAt(st.rates, currentMonth());
  const curFrom = [...sorted].reverse().find((r) => r.from.slice(0, 7) <= currentMonth())?.from;
  const rp = usePager(sorted.length);
  const lp = usePager(st.logs.length);
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;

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
                    ? `Đã lưu lãi suất ${fmtRate(rate)}/tháng từ ${fmtMonth(from.slice(0, 7))} — đã tính lại CP tài chính ${fmtMonth(past[0])}–${fmtMonth(past[1])}, ghi nhật ký kèm lý do.`
                    : `Đã lưu lãi suất ${fmtRate(rate)}/tháng từ ${fmtMonth(from.slice(0, 7))} — các tháng trước giữ nguyên.`,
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
                flash(`Đã xoá mốc lãi suất từ ${fmtMonth(del.slice(0, 7))} — các tháng đó áp mốc liền trước.`);
              }
              return err;
            }}
          />
        )}
      </AnimatePresence>

      <InfoCard>
        <InfoLine
          items={[
            ['Lãi suất hiện hành', curNow === null ? <span className="text-rose-700">chưa nhập</span> : `${fmtRate(curNow)}/tháng (≈ ${fmtRate(Math.round(curNow * 12 * 100) / 100)}/năm)`],
            ['Áp dụng từ', curFrom ? fmtMonth(curFrom.slice(0, 7)) : '—'],
            ['Phạm vi', 'Chung toàn công ty'],
            ['Số mốc', String(sorted.length)],
          ]}
        />
      </InfoCard>

      <Panel collapsible
        title="Lãi suất theo mốc hiệu lực"
        icon={Percent}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} disabled={!canEdit} title={canEdit ? undefined : finDenyMsg(role, 'editRate')} onClick={() => setEdit({ from: `${addMonth(currentMonth(), 1)}-01` })} data-testid="fin-rate-add">
            Thay đổi lãi suất
          </Btn>
        }
        footer="Lãi suất áp từ tháng hiệu lực đến trước mốc kế tiếp — các tháng trước không tính lại. Mốc hiệu lực chọn theo tháng / năm (áp từ ngày 01 của tháng), mỗi tháng 1 mức lãi suất. Thêm / sửa / xoá mốc có hiệu lực ở tháng đã qua thì CP tài chính các tháng đó được tính lại: bắt buộc nhập lý do, nhật ký ghi các tháng tính lại."
      >
        <table className={erp.table} data-testid="fin-rate-table">
          <thead>
            <tr>
              {['Hiệu lực từ tháng', 'Đến tháng', 'Lãi suất (%/tháng)', '≈ %/năm', 'Ghi chú', 'Người nhập', 'Thời điểm', ''].map((h, i) => (
                <th key={i} className={`${th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 7 ? 'border-r-0' : ''} ${i === 2 || i === 3 ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(rp.start, rp.start + rp.size).map((r, k) => {
              const next = sorted[rp.start + k + 1];
              const active = r.from <= today() && (!next || next.from > today());
              return (
                <tr key={r.from} className={active ? 'bg-emerald-50/60' : ''}>
                  <td className={`${td} border-l-0 font-semibold`}>
                    {fmtMonth(r.from.slice(0, 7))} {active && <span className="ml-1 text-[10.5px] font-semibold text-emerald-700">đang áp dụng</span>}
                  </td>
                  <td className={`${td} text-slate-600`}>{next ? fmtMonth(addMonth(next.from.slice(0, 7), -1)) : 'nay'}</td>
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
        <Pager len={sorted.length} {...rp} testid="fin-rate-pager" />
      </Panel>

      <Panel collapsible title="Nhật ký thay đổi lãi suất" icon={History} noPad>
        <table className={erp.table}>
          <tbody>
            {st.logs.slice(lp.start, lp.start + lp.size).map((l, i) => (
              <tr key={i}>
                <td className={`${td} border-l-0 text-slate-500 w-[150px]`}>{dmyhm(l.at)}</td>
                <td className={`${td} w-[80px]`}>{l.by}</td>
                <td className={`${td} font-semibold w-[160px]`}>{l.action}</td>
                <td className={`${erp.td} border-r-0 text-slate-600`}>{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager len={st.logs.length} {...lp} testid="fin-log-pager" />
      </Panel>
    </div>
  );
};

/** Năm chọn được cho mốc lãi suất: 3 năm trước → năm sau (giữ năm của mốc đang sửa). */
const rateYears = (from: string) => {
  const y = Number(currentMonth().slice(0, 4));
  return [...new Set([...Array.from({ length: 5 }, (_, i) => String(y - 3 + i)), from.slice(0, 4)])].sort();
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
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">{editing ? `Sửa mốc lãi suất từ ${fmtMonth(init.from.slice(0, 7))}` : 'Thay đổi lãi suất'}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">
          <FormRow label="Hiệu lực từ tháng" required hint="Áp từ ngày 01 của tháng chọn">
            <div className="flex items-center gap-1.5" data-testid="fin-rate-from">
              <select
                value={from.slice(5, 7)}
                disabled={editing}
                onChange={(e) => (setFrom(`${from.slice(0, 4)}-${e.target.value}-01`), setErr(''))}
                className={`${erp.input} w-[92px] disabled:bg-slate-100`}
                data-testid="fin-rate-month"
              >
                {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                  <option key={m} value={m}>
                    Tháng {m}
                  </option>
                ))}
              </select>
              <span className="text-slate-400">/</span>
              <select
                value={from.slice(0, 4)}
                disabled={editing}
                onChange={(e) => (setFrom(`${e.target.value}-${from.slice(5, 7)}-01`), setErr(''))}
                className={`${erp.input} w-[88px] disabled:bg-slate-100`}
                data-testid="fin-rate-year"
              >
                {rateYears(from).map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </div>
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
              Trước {fmtMonth(from.slice(0, 7))}: giữ {prev === null ? 'không có lãi suất' : `${fmtRate(prev)}/tháng`} — không tính lại.
            </div>
            <div>
              Từ {fmtMonth(from.slice(0, 7))}
              {next ? ` đến trước ${fmtMonth(next.from.slice(0, 7))} (mốc kế tiếp ${fmtRate(next.rate)})` : ' trở đi'}: áp lãi suất mới.
            </div>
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
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">Xoá mốc lãi suất từ {fmtMonth(from.slice(0, 7))}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">
          <div className="px-3 py-2 rounded-[3px] bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600 space-y-0.5">
            <div>
              Mốc {fmtRate(old?.rate ?? 0)}/tháng bị xoá — các tháng của mốc này chuyển sang {prev === null ? 'không có lãi suất (CP tài chính = 0)' : `${fmtRate(prev)}/tháng của mốc liền trước`}.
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
          <li>Số liệu đầu vào (thu, chi) đọc từ màn nguồn — màn này không sửa được; lãi suất do CFO nhập; CP quản lý phân bổ = số MM Kế toán import (quyền Import) × định mức tháng CFO nhập, 2 mức Nội bộ / Staffing theo Loại khai khi import (quyền Nhập / sửa lãi suất & định mức).</li>
          <li>Mọi thay đổi lãi suất ghi nhật ký kèm người thực hiện.</li>
        </ul>
      </Panel>
    </div>
  );
};
