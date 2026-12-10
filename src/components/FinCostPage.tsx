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
import { AlertTriangle, BarChart3, Building2, Calculator, Check, FileDown, Filter, FolderKanban, History, Info, PenLine, Percent, Plus, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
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
  rateMixText,
  rateOn,
  removeRate,
  today,
  resetFinPerms,
  saveRate,
  setFinPerm,
  useFinCost,
  closedMonthOf,
  postCloseEndOf,
} from '../business/finCostStore';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Segmented, erp } from './erp/Erp';
import { MgmtImportTab } from './FinMgmtImport';

const CRUMBS = ['Quản trị dự án & Tài chính', 'CP tài chính'];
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

// ==========================================================================
// Page
// ==========================================================================
export const FinCostPage: React.FC<{ onNavigate?: (item: string) => void }> = ({ onNavigate }) => {
  const [role, setRole] = useState<FinRole>('CFO');
  const [tab, setTab] = useState<'overview' | 'rate' | 'mgmt' | 'perm'>('overview');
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
          { key: 'overview', label: 'Tổng quan (công ty / khối / dự án)', icon: Building2 },
          { key: 'rate', label: 'Lãi suất (CFO)', icon: Percent },
          { key: 'mgmt', label: 'CP quản lý phân bổ (import)', icon: Upload },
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
        <OverviewTab data={data} onNavigate={onNavigate} />
      ) : tab === 'mgmt' ? (
        <MgmtImportTab role={role} flash={flash} />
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
      từ tập đoàn (ver chốt mới nhất; tháng chưa có ver chốt ⇒ số Kế toán import; không có ⇒ 0) + CP tài chính cùng tháng (hệ thống tự tính vòng). Lãi suất tháng: theo mốc hiệu lực (tháng / năm) CFO nhập. Tính đến tháng chốt số của chỉ tiêu Chi phí; dự án Đóng dừng ở tháng đóng (còn phát sinh sau đóng ⇒ tính tiếp đến tháng phát sinh cuối).
    </span>
  </div>
);

// ==========================================================================
// Bảng tính CP tài chính theo tháng (dùng chung)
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

/** Bảng tính CP tài chính theo tháng (chỉ tiêu × tháng) — dùng chung tab Chi tiết dự án và tab Tổng quan (cộng nhiều dự án). */
const FlowTable: React.FC<{
  rows: FlowRow[];
  /** Tháng sau tháng chốt số — hiện cột trống, chưa tính. */
  pending: string[];
  pendingTip: string;
  totalLabel: string;
  showParts: boolean;
  rates: FinRate[];
  onNavigate?: (item: string) => void;
  testid: string;
  openHint?: string;
  finHint?: string;
  finTip?: (r: FlowRow) => string;
}> = ({ rows, pending, pendingTip, totalLabel, showParts, rates, onNavigate, testid, openHint = 'Tháng đầu dự án = 0', finHint, finTip }) => {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const sum = (f: (r: FlowRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const rateChanges = new Map<string, string[]>();
  rates.forEach((x) => rateChanges.set(x.from.slice(0, 7), [...(rateChanges.get(x.from.slice(0, 7)) || []), fmtMonth(x.from.slice(0, 7))]));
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
          { key: 'mgmt', label: 'CP quản lý phân bổ từ tập đoàn', hint: 'Ver chốt mới nhất ở màn CP quản lý phân bổ; tháng chưa có ver ⇒ số Kế toán import (tab CP quản lý phân bổ)', v: (r) => r.mgmt, total: 'sum', kind: 'sub', link: 'CP quản lý phân bổ' },
          { key: 'finIn', label: 'Chi phí tài chính', hint: 'Tính cùng tháng — bằng dòng Chi phí tài chính bên dưới', v: (r) => r.fin, total: 'sum', kind: 'sub' },
        ] as LineDef[])
      : []),
    { key: 'open', label: 'Luỹ kế dòng tiền kỳ trước', hint: openHint, v: (r) => r.open, total: 'first', kind: 'cum' },
    { key: 'diff', label: 'Chênh lệch kỳ này', hint: '= Dòng tiền thu − Dòng tiền chi', v: (r) => r.diff, total: 'sum' },
    { key: 'close', label: 'Luỹ kế dòng tiền cuối kỳ này', hint: '= Luỹ kế kỳ trước + Chênh lệch kỳ này', v: (r) => r.close, total: 'last', kind: 'cum' },
    { key: 'fin', label: 'Chi phí tài chính', hint: '= IF(Luỹ kế cuối kỳ > 0; 0; −Luỹ kế cuối kỳ × Lãi suất)', v: (r) => r.fin, total: 'sum', kind: 'result', ...(finHint ? { hint: finHint } : {}) },
    { key: 'rate', label: 'Lãi suất (%/tháng)', hint: 'CFO nhập — theo mốc hiệu lực tháng / năm', v: (r) => r.rate ?? NaN, total: 'none', kind: 'rate' },
  ];
  const lineBg = (l: LineDef) => (l.kind === 'cum' ? 'bg-[#f8d9c4]' : l.kind === 'result' ? 'bg-amber-50' : l.kind === 'main' ? 'bg-[#f3f6fa]' : 'bg-white');
  const totalOf = (l: LineDef) => (l.total === 'sum' ? sum(l.v) : l.total === 'first' ? (first ? l.v(first) : 0) : l.total === 'last' ? (last ? l.v(last) : 0) : null);
  const chiTip = (r: FlowRow) =>
    `${fmtMonth(r.month)} — Dòng tiền chi ${vnd(r.chi)}\n  Chi phí sản xuất: ${vnd(r.sx)}\n+ Chi phí kinh doanh: ${vnd(r.kd)}\n+ Chi phí chung: ${vnd(r.vh)}\n+ CP quản lý phân bổ từ tập đoàn: ${vnd(r.mgmt)}\n+ Chi phí tài chính: ${vnd(r.fin)}`;
  const finTipDefault = (r: FlowRow) =>
    r.rate === null
      ? `${fmtMonth(r.month)}: chưa có lãi suất ⇒ CP tài chính = 0`
      : r.close > 0
        ? `${fmtMonth(r.month)}: luỹ kế cuối kỳ ${vnd(r.close)} > 0 ⇒ CP tài chính = 0`
        : `${fmtMonth(r.month)}: −(luỹ kế cuối kỳ ${vnd(r.close)}) × ${fmtRate(r.rate)} = ${vnd(r.fin)}`;

  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;

  return (
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid={testid}>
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
                  <th
                    key={m}
                    className={`${th} text-center border-t-0 min-w-[96px] !bg-[#f8fafc] !text-slate-400 !font-medium`}
                    title={pendingTip}
                    data-testid="fin-pending-col"
                  >
                    {fmtMonth(m)}
                    <div className="mt-0.5">
                      <span className="inline-block px-1.5 rounded-full border border-amber-200 bg-amber-50 text-[10px] font-normal text-amber-700">chưa chốt số</span>
                    </div>
                  </th>
                ))}
                <th className={`${th} text-right border-t-0 min-w-[124px] !bg-[#e3ebf5] border-l-2 !border-l-[#9fb3cc] border-r-0`}>{totalLabel}</th>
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
                          title={l.key === 'fin' ? (finTip || finTipDefault)(r) : l.key === 'chi' ? chiTip(r) : l.key === 'rate' ? rateMixText(rates, r.month) || undefined : undefined}
                        >
                          {l.kind === 'rate' ? (Number.isNaN(v) ? <span className="text-rose-600">chưa có</span> : fmtRate(v)) : <Num n={v} zero={l.kind === 'sub' ? '' : '0'} />}
                        </td>
                      );
                    })}
                    {pending.map((m) => (
                      <td key={m} className={`${erp.td} ${bg} text-center text-slate-400`} title={pendingTip}>
                        —
                      </td>
                    ))}
                    <td className={`${num} ${bg} font-semibold border-l-2 !border-l-[#9fb3cc] border-r-0`}>{t === null ? '' : <Num n={t} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
  );
};

// ==========================================================================
// Tab 1 — Tổng quan: xem theo Toàn công ty / Khối / Dự án — cùng một bố cục bảng tính theo tháng
// ==========================================================================
type ViewMode = 'division' | 'project';

/** Bảng tháng của nhiều dự án: cộng từng khoản; luỹ kế = Σ luỹ kế cuối kỳ gần nhất của từng dự án (dự án đã dừng giữ luỹ kế cuối). */
const aggFlow = (fls: FlowRow[][], months: string[], rates: FinRate[]): FlowRow[] => {
  const lastClose = (fl: FlowRow[], m: string) => {
    let c = 0;
    for (const r of fl) if (r.month <= m) c = r.close;
    return c;
  };
  return months.map((m) => {
    const rs = fls.map((fl) => fl.find((r) => r.month === m)).filter((r): r is FlowRow => !!r);
    const add = (k: 'thu' | 'sx' | 'kd' | 'vh' | 'mgmt' | 'fin' | 'chi' | 'diff') => rs.reduce((a, r) => a + r[k], 0);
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
      fin: add('fin'),
      open: fls.reduce((a, fl) => a + lastClose(fl, addMonth(m, -1)), 0),
      close: fls.reduce((a, fl) => a + lastClose(fl, m), 0),
    };
  });
};

/** Dự án có tháng trong kỳ + luỹ kế cuối kỳ của dự án. */
const periodAgg = (rows: FlowRow[], inPeriod: (m: string) => boolean) => {
  const ys = rows.filter((r) => inPeriod(r.month));
  return { has: ys.length > 0, close: ys[ys.length - 1]?.close ?? 0 };
};

const OverviewTab: React.FC<{ data: FinData; onNavigate?: (item: string) => void }> = ({ data, onNavigate }) => {
  const { st, scoped, flows, to, now, ownDiv } = data;
  const withFlow = useMemo(() => scoped.filter((p) => (flows.get(p.id) || []).length), [scoped, flows]);
  const divs = DIVISIONS.filter((d) => withFlow.some((p) => p.division === d));
  const [mode, setMode] = useState<ViewMode>('division');
  const [divPick, setDivPick] = useState('all');
  const ALL_DIV = 'all'; // Khối = Toàn công ty (cộng mọi khối)
  const division = ownDiv ?? (divPick === ALL_DIV || divs.includes(divPick) ? divPick : ALL_DIV); // GĐK khoá khối phụ trách
  const [projectId, setProjectId] = useState('');
  const p = withFlow.find((x) => x.id === projectId) || withFlow.find((x) => (flows.get(x.id) || []).some((r) => r.fin > 0)) || withFlow[0];
  const [periodPick, setPeriod] = useState<string>((to || now).slice(0, 4));
  const [showParts, setShowParts] = useState(true);

  const members = mode === 'project' ? (p ? [p] : []) : division !== ALL_DIV ? withFlow.filter((x) => x.division === division) : withFlow;
  const fls = members.map((x) => flows.get(x.id) || []);
  const years = [...new Set(fls.flatMap((fl) => fl.map((r) => r.month.slice(0, 4))))].sort().reverse();
  const period = periodPick === 'all' || years.includes(periodPick) ? periodPick : years[0] || 'all';
  const inPeriod = (m: string) => period === 'all' || m.startsWith(period);
  const scope = mode === 'division' ? (division === ALL_DIV ? 'Toàn công ty' : `Khối ${division}`) : p ? `${p.masterCode} — ${p.name}` : '';
  const periodText = period === 'all' ? (mode === 'project' ? 'Cả vòng đời dự án' : 'Cả giai đoạn') : `Năm ${period}`;

  // Dòng tháng: dự án ⇒ chuỗi của dự án; khối / công ty ⇒ cộng các dự án, từ tháng đầu có dòng tiền đến tháng chốt số
  const rows: FlowRow[] = useMemo(() => {
    if (mode === 'project') return fls[0]?.filter((r) => inPeriod(r.month)) || [];
    const ms = fls.flatMap((fl) => fl.map((r) => r.month)).filter(inPeriod).sort();
    return ms.length ? aggFlow(fls, monthRange(ms[0], ms[ms.length - 1]), st.rates) : [];
  }, [mode, members.map((x) => x.id).join(), flows, period, st.rates]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = rows[rows.length - 1];
  const sum = (f: (r: FlowRow) => number) => rows.reduce((a, r) => a + f(r), 0);

  // Tháng sau tháng chốt số đến hiện tại (dự án đã đóng: không có — chuỗi dừng ở tháng đóng / tháng phát sinh cuối)
  const closedM = mode === 'project' && p ? closedMonthOf(p) : null;
  const postEnd = mode === 'project' && p ? postCloseEndOf(p, to) : null;
  const pendEnd = closedM && closedM < now ? postEnd || closedM : now;
  const pending = to && rows.length ? monthRange(addMonth(to, 1), pendEnd).filter(inPeriod) : [];
  const pendingTip = `Chưa chốt số thực tế (số thực tế đến ${fmtMonth(to)}) — chưa tính CP tài chính`;

  // Dự án có dòng tiền trong kỳ (khối / công ty)
  const list = members.map((x, i) => ({ p: x, a: periodAgg(fls[i], inPeriod) })).filter(({ a }) => a.has);
  const negNow = list.filter(({ a }) => a.close < 0).length;
  const finCount = (m: string) => fls.filter((fl) => (fl.find((r) => r.month === m)?.fin || 0) > 0).length;
  const aggFinTip = (r: FlowRow) =>
    `${fmtMonth(r.month)}: cộng CP tài chính của ${finCount(r.month)} dự án có luỹ kế cuối kỳ âm = ${vnd(r.fin)}\nMỗi dự án tính riêng theo luỹ kế của dự án — dự án dương không bù cho dự án âm.`;

  const info: [string, React.ReactNode][][] =
    mode === 'project' && p
      ? [
          [
            ['Khối', p.division],
            ['Tên dự án', p.name],
            ['Thời gian dự án', `${dmy(p.startDate)} → ${p.closedAt ? `đóng ${dmy(p.closedAt)}` : dmy(p.endDate)}`],
          ],
          [
            ['Mã dự án', <span className={`${erp.code} font-semibold`}>{p.masterCode}</span>],
            ['Trạng thái', bizStatusLabel(p.status)],
            ['Kỳ tính', `${fmtMonth(rows[0]?.month || '')} → ${fmtMonth(last?.month || to)} (${rows.length} tháng, ${postEnd ? `đóng ${fmtMonth(closedM!)}, tính tiếp đến tháng phát sinh cuối sau đóng` : closedM && closedM < to ? 'đến tháng đóng dự án' : 'đến tháng chốt số'})`],
          ],
        ]
      : [
          [
            ['Phạm vi', scope],
            ['Số dự án', `${list.length} dự án có dòng tiền trong kỳ`],
            ['Dự án luỹ kế âm', `${negNow} / ${list.length} (cuối kỳ)`],
          ],
          [
            ['Khối', division === ALL_DIV ? divs.join(', ') : division],
            ['Kỳ xem', periodText],
            ['Kỳ tính', `${fmtMonth(rows[0]?.month || '')} → ${fmtMonth(last?.month || to)} (${rows.length} tháng, đến tháng chốt số)`],
          ],
        ];

  if (!withFlow.length) return <p className="text-[12px] text-slate-500">Chưa có dự án phát sinh dòng tiền trong phạm vi xem.</p>;

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showParts} onChange={(e) => setShowParts(e.target.checked)} data-testid="fin-show-parts" /> Hiện chi tiết dòng tiền chi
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
        {mode === 'division' && (
          <FilterCell label="Khối">
            <select
              value={division}
              disabled={!!ownDiv}
              onChange={(e) => setDivPick(e.target.value)}
              className={`${erp.input} w-auto disabled:bg-slate-100`}
              title={ownDiv ? `Chỉ có quyền xem khối phụ trách (${ownDiv})` : undefined}
              data-testid="fin-khoi"
            >
              {!ownDiv && <option value={ALL_DIV}>Toàn công ty</option>}
              {divs.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </FilterCell>
        )}
        {mode === 'project' && p && (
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
        )}
        <FilterCell label="Kỳ">
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className={`${erp.input} w-auto`} data-testid="fin-period">
            <option value="all">{mode === 'project' ? 'Cả vòng đời dự án' : 'Cả giai đoạn'}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>
        </FilterCell>
      </FilterBar>

      <Panel collapsible title={mode === 'project' ? 'Thông tin dự án' : `Thông tin phạm vi — ${scope}`} icon={mode === 'project' ? FolderKanban : Building2} noPad>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px] table-fixed min-w-[720px]" data-testid="fin-info">
            <tbody>
              {info.map((row, i) => (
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
        <KpiBox label="Dòng tiền thu" value={vnd(sum((r) => r.thu))} valueText={vnd(sum((r) => r.thu))} sub={periodText} />
        <KpiBox label="Dòng tiền chi (gồm CP tài chính)" value={vnd(sum((r) => r.chi))} valueText={vnd(sum((r) => r.chi))} sub={periodText} />
        <KpiBox label="Luỹ kế dòng tiền cuối kỳ" value={<Num n={last?.close || 0} />} valueText={vnd(last?.close || 0)} tone={(last?.close || 0) < 0 ? 'bad' : 'good'} sub={`Đến ${fmtMonth(last?.month || '')}`} />
        <KpiBox label="CP tài chính" value={vnd(sum((r) => r.fin))} valueText={vnd(sum((r) => r.fin))} tone={sum((r) => r.fin) > 0 ? 'bad' : 'neutral'} sub={mode === 'project' ? 'Σ các tháng luỹ kế âm' : `Cộng ${list.length} dự án`} />
        {mode === 'project' ? (
          <KpiBox label="Số tháng luỹ kế âm" value={`${rows.filter((r) => r.close < 0).length} / ${rows.length}`} tone={rows.some((r) => r.close < 0) ? 'bad' : 'good'} sub="Tháng phát sinh CP tài chính" />
        ) : (
          <KpiBox label="Dự án đang âm luỹ kế" value={`${negNow} / ${list.length}`} tone={negNow ? 'bad' : 'good'} sub="Âm ⇒ phát sinh CP tài chính" />
        )}
      </div>

      <Panel collapsible title={`Luỹ kế dòng tiền cuối kỳ theo tháng — ${mode === 'project' && p ? p.masterCode : scope}`} icon={BarChart3} actions={<span className="text-[11px] text-slate-500">Cột đỏ = luỹ kế âm ⇒ phát sinh CP tài chính</span>}>
        <BarChart points={rows.map((r) => ({ label: rows.length > 18 ? r.month.slice(5) : `T${r.month.slice(5)}/${r.month.slice(2, 4)}`, value: r.close, title: `${fmtMonth(r.month)}: luỹ kế cuối kỳ ${vnd(r.close)} · CP tài chính ${vnd(r.fin)}` }))} height={180} />
      </Panel>

      <FormulaNote />

      <Panel
        collapsible
        title={`Bảng tính CP tài chính theo tháng — ${mode === 'project' && p ? p.masterCode : scope}`}
        icon={Calculator}
        noPad
        footer={
          mode === 'project'
            ? 'ĐVT: VNĐ. Rê chuột vào ô Dòng tiền chi để xem từng khoản chi, ô Chi phí tài chính để xem cách tính. ◆ = tháng đổi lãi suất. Cột "chưa chốt số" = tháng sau tháng chốt số, chưa tính.'
            : `ĐVT: VNĐ. Cộng ${list.length} dự án. Luỹ kế = cộng luỹ kế cuối kỳ của từng dự án (dự án đã dừng giữ luỹ kế cuối); CP tài chính = cộng CP tài chính từng dự án — mỗi dự án tính riêng, dự án dương không bù cho dự án âm. ◆ = tháng đổi lãi suất. Cột "chưa chốt số" = tháng sau tháng chốt số, chưa tính.`
        }
      >
        <FlowTable
          rows={rows}
          pending={pending}
          pendingTip={pendingTip}
          totalLabel={periodText}
          showParts={showParts}
          rates={st.rates}
          onNavigate={onNavigate}
          testid="fin-flow-table"
          {...(mode === 'project'
            ? {}
            : {
                openHint: 'Cộng luỹ kế cuối kỳ trước của các dự án (mang sang từ kỳ trước)',
                finHint: '= Cộng CP tài chính từng dự án (mỗi dự án: IF(Luỹ kế cuối kỳ > 0; 0; −Luỹ kế × Lãi suất))',
                finTip: aggFinTip,
              })}
        />
      </Panel>

    </div>
  );
};

// ==========================================================================
// Tab 3 — Lãi suất (CFO): mốc hiệu lực theo tháng / năm + nhật ký
// ==========================================================================
const PAGE_SIZE = 10;
/** Phân trang 10 dòng / trang; số dòng tăng (thêm mốc / ghi nhật ký) ⇒ giữ trang, vượt số trang ⇒ về trang cuối. */
const usePager = (len: number) => {
  const pages = Math.max(1, Math.ceil(len / PAGE_SIZE));
  const [page, setPage] = useState(0);
  const cur = Math.min(page, pages - 1);
  return { pages, cur, start: cur * PAGE_SIZE, setPage };
};
const Pager: React.FC<{ len: number; pages: number; cur: number; setPage: (n: number) => void; testid: string }> = ({ len, pages, cur, setPage, testid }) =>
  len ? (
    <div className="flex items-center justify-end gap-2 px-3 py-1.5 border-t border-slate-200 text-[12px] text-slate-600" data-testid={testid}>
      <span>
        {cur * PAGE_SIZE + 1}–{Math.min(len, (cur + 1) * PAGE_SIZE)} / {len} dòng
      </span>
      <Btn className="h-7 !px-2" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
        ‹ Trước
      </Btn>
      <span>
        Trang {cur + 1}/{pages}
      </span>
      <Btn className="h-7 !px-2" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
        Sau ›
      </Btn>
    </div>
  ) : null;

const RateTab: React.FC<{ role: FinRole; flash: Flash }> = ({ role, flash }) => {
  const st = useFinCost();
  const canEdit = finCan(st, role, 'editRate');
  const [edit, setEdit] = useState<{ from: string; rate?: number; note?: string } | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const sorted = [...st.rates].sort((a, b) => a.from.localeCompare(b.from));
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
            {sorted.slice(rp.start, rp.start + PAGE_SIZE).map((r, k) => {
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
            {st.logs.slice(lp.start, lp.start + PAGE_SIZE).map((l, i) => (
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
          <li>Số liệu đầu vào (thu, chi) đọc từ màn nguồn — màn này không sửa được; lãi suất do CFO nhập; CP quản lý phân bổ lấy ver chốt, tháng chưa có ver ⇒ Kế toán import (quyền Import CP quản lý phân bổ).</li>
          <li>Mọi thay đổi lãi suất ghi nhật ký kèm người thực hiện.</li>
        </ul>
      </Panel>
    </div>
  );
};
