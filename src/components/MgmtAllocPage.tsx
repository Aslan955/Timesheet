/**
 * MgmtAllocPage — "CP quản lý được phân bổ từ tập đoàn" (Quản trị dự án & Tài chính).
 *
 *  CP quản lý phân bổ (dự án, tháng) = Số MM của dự án trong tháng × Định mức tháng (VNĐ / MM).
 *  Số MM KHÔNG nhập tay — số giờ log: NV nội bộ đọc thẳng DB Jira, NV staffing lấy Quản lý staffing › Bảng chấm công. MM dự án = Σ theo NV (giờ NV log vào dự án ÷ tổng giờ NV log trong tháng, mọi dự án).
 *  Chốt số: Kế toán chốt ⇒ 1 ver mới của tháng (v1, v2…, chốt lại cần lý do); số áp dụng = ver mới nhất; tháng chưa chốt = tạm tính, chưa đẩy đi.
 *  Tab:
 *   1. Bảng phân bổ theo dự án — lưới dự án × 12 tháng (MM hoặc VNĐ), bấm ô xem giờ log từng NV; chốt số / lịch sử ver; đối soát MM.
 *   2. CP phân bổ từng dự án — theo tháng + luỹ kế.
 *   3. Định mức (CFO) — định mức từng tháng; nhật ký.
 *   4. Phân quyền.
 *  Mọi thao tác kiểm theo QUYỀN (ma trận Vai trò × Quyền) — vai trò chỉ là công tắc thử nghiệm.
 *  Logic: src/business/mgmtAllocStore.ts (định mức, ver chốt, quyền) + src/business/mgmtHours.ts (số giờ 2 nguồn → MM).
 */
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Calculator, Check, Clock, FileDown, Filter, FolderKanban, History, Lock, LockOpen, PenLine, Scale, ShieldCheck, Table2, X } from 'lucide-react';
import { BizProject, DIVISIONS, bizStatusLabel } from '../business/BusinessProjectContext';
import {
  GDK_DIVISION,
  MGMT_PERMS,
  MgmtRole,
  MgmtVersion,
  MmSource,
  afterPeriodNote,
  allocOf,
  can,
  canView,
  cfoRateOf,
  denyMsg,
  fmtMonth,
  isAllocatable,
  isLocked,
  idxFor,
  isOpenMonth,
  latestVer,
  liveMmOf,
  lockMonth,
  mmOf,
  monthsOf,
  rateOf,
  roundMm,
  setRate,
  useMgmtAlloc,
  verMmOf,
  versionsOf,
  viewDivision,
} from '../business/mgmtAllocStore';
import { useMgmtMm } from '../business/mgmtHours';
import { MgmtPermissionTab } from './MgmtPermissionTab';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Segmented, Tag, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
const CRUMBS = ['Quản trị dự án & Tài chính', 'CP quản lý phân bổ từ tập đoàn'];
const ALL = 'Tất cả';
const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/** Nhãn trạng thái dự án trong lưới: chấm màu + chữ; dự án đã đóng kèm ngày đóng. */
const STATUS_STYLE: Record<string, { cls: string; dot: string }> = {
  'Đang thực hiện': { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  'Bảo hành': { cls: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500' },
  Pending: { cls: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  'Đã đóng': { cls: 'bg-slate-100 text-slate-600 border-slate-300', dot: 'bg-slate-400' },
};
const ProjectStatus: React.FC<{ p: BizProject }> = ({ p }) => {
  const label = p.closedAt || p.status === 'Kết thúc' ? 'Đã đóng' : bizStatusLabel(p.status);
  const st = STATUS_STYLE[label] || { cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-400' };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-px rounded-full border text-[11px] font-semibold whitespace-nowrap ${st.cls}`}
      title={`${label}${p.closedAt ? ` ngày ${dmy(p.closedAt)}` : ''}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
      {label}
      {p.closedAt && <span className="font-normal opacity-75 tabular-nums">· {dmy(p.closedAt)}</span>}
    </span>
  );
};
const YEARS = [2026, 2025];
const vnd = (n: number) => Math.round(n).toLocaleString('en-US');
const mmText = (n: number) => (n ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '');
const dmyhm = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

type Flash = (msg: string, kind?: 'ok' | 'error') => void;

/** Dải lọc một hàng — cùng kiểu Báo cáo hiệu quả dự án. */
const FilterBar: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 bg-[#f3f6fa] border border-slate-200 rounded-[4px] [&_input]:h-7 [&_select]:h-7 [&_input]:text-[12px] [&_select]:text-[12px]">
    <span className="flex items-center gap-1.5 text-[12px] font-bold text-[#1e3a5f] pr-3 border-r border-slate-300 whitespace-nowrap">
      <Filter size={13} className="text-[#1f5fa8]" /> Lọc
    </span>
    {children}
    {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
  </div>
);
const FilterCell: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex items-center gap-1.5 min-w-0">
    <span className="text-[12px] text-slate-600 whitespace-nowrap">{label}</span>
    {children}
  </label>
);

// ==========================================================================
// Page
// ==========================================================================
export const MgmtAllocPage: React.FC = () => {
  const [role, setRole] = useState<MgmtRole>('Kế toán');
  const [tab, setTab] = useState<'alloc' | 'project' | 'rate' | 'perm'>('alloc');
  const [projectId, setProjectId] = useState('');
  const [year, setYear] = useState(2026);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3000);
  };
  const st = useMgmtAlloc();
  const months = monthsOf(year);
  const lockedCount = months.filter((m) => isLocked(st, m)).length;
  const noRate = months.filter((m) => rateOf(st, m) === null);

  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Chi phí quản lý được phân bổ từ tập đoàn"
        actions={
          <Btn icon={FileDown} onClick={() => flash(`Prototype: xuất Excel bảng phân bổ năm ${year} (MM + CP phân bổ theo dự án × tháng theo ver mới nhất, kèm sheet giờ log theo nhân viên (nguồn Jira / bảng chấm công staffing) và danh sách ver chốt).`)}>
            Xuất Excel
          </Btn>
        }
        meta={[
          { label: 'Năm', value: year },
          { label: 'Tháng đã chốt', value: `${lockedCount} / 12` },
          { label: 'Tháng chưa có định mức', value: noRate.length ? <span className="text-rose-700">{noRate.map(fmtMonth).join(', ')}</span> : 'không' },
          { label: 'Nguồn số giờ', value: 'Jira (NV nội bộ) + Bảng chấm công staffing (NV staffing)' },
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
        <Segmented
          options={[
            { key: 'Kế toán', label: 'Kế toán' },
            { key: 'CFO', label: 'CFO' },
            { key: 'BOD', label: 'BOD' },
            { key: 'GĐK', label: `GĐK (khối ${GDK_DIVISION})` },
          ]}
          value={role}
          onChange={setRole}
        />
        <span className="text-slate-500" data-testid="role-perms">
          Quyền: {st.perms[role].length ? st.perms[role].map((k) => MGMT_PERMS.find((x) => x.key === k)!.label).join(' · ') : <span className="text-rose-700">không có quyền nào</span>}
        </span>
      </div>

      <FolderTabs
        tabs={[
          { key: 'alloc', label: 'Bảng phân bổ theo dự án', icon: Table2 },
          { key: 'project', label: 'CP phân bổ từng dự án', icon: FolderKanban },
          { key: 'rate', label: `Định mức (CFO)${noRate.length ? ` · thiếu ${noRate.length} tháng` : ''}`, icon: Calculator },
          { key: 'perm', label: 'Phân quyền', icon: ShieldCheck },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'perm' ? (
        <MgmtPermissionTab role={role} flash={flash} />
      ) : !canView(st, role) ? (
        <Panel title="Không có quyền xem" icon={ShieldCheck}>
          <p className="text-[12px] text-slate-600" data-testid="no-view">
            {denyMsg(role, 'view')} Cấp quyền <b>Xem (khối phụ trách)</b> hoặc <b>Xem toàn công ty</b> ở tab Phân quyền để vào màn này.
          </p>
        </Panel>
      ) : tab === 'alloc' ? (
        <AllocTab role={role} year={year} setYear={setYear} flash={flash} onOpenProject={(id) => (setProjectId(id), setTab('project'))} />
      ) : tab === 'project' ? (
        <ProjectTab key={projectId} role={role} projectId={projectId} onProjectChange={setProjectId} flash={flash} />
      ) : (
        <RateTab role={role} year={year} setYear={setYear} flash={flash} />
      )}
    </ErpPage>
  );
};

// ==========================================================================
// Tab 1 — Bảng phân bổ theo dự án
// ==========================================================================
const hrs = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const ratioText = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

const AllocTab: React.FC<{ role: MgmtRole; year: number; setYear: (y: number) => void; flash: Flash; onOpenProject: (id: string) => void }> = ({ role, year, setYear, flash, onOpenProject }) => {
  const { st, src, projects } = useMgmtMm();
  const months = monthsOf(year);
  const ownDiv = viewDivision(st, role); // null = xem mọi khối
  const [divisionPick, setDivision] = useState(ALL);
  const division = ownDiv ?? divisionPick;
  const [q, setQ] = useState('');
  const [view, setView] = useState<'mm' | 'vnd'>('mm');
  const [cell, setCell] = useState<{ p: BizProject; m: string } | null>(null);
  const [verM, setVerM] = useState<string | null>(null);
  const canDetail = can(st, role, 'viewWorklog');

  // Dự án trong bảng = dự án có giờ log (MM > 0) trong năm
  const list = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return projects
      .filter(isAllocatable)
      .filter((p) => division === ALL || p.division === division)
      .filter((p) => !kw || `${p.masterCode} ${p.name}`.toLowerCase().includes(kw))
      .filter((p) => months.some((m) => mmOf(st, src, p, m) > 0))
      .sort((a, b) => a.division.localeCompare(b.division) || a.masterCode.localeCompare(b.masterCode));
  }, [projects, division, q, st, src, year]);

  const khois = [...new Set(list.map((p) => p.division))];
  const sumMm = (ps: BizProject[], ms: string[]) => roundMm(ps.reduce((a, p) => a + ms.reduce((b, m) => b + mmOf(st, src, p, m), 0), 0));
  const sumVnd = (ps: BizProject[], ms: string[]) => ps.reduce((a, p) => a + ms.reduce((b, m) => b + (allocOf(st, src, p, m) ?? 0), 0), 0);
  const totalMm = sumMm(list, months);
  const totalVnd = sumVnd(list, months);
  const missingRate = months.filter((m) => rateOf(st, m) === null && list.some((p) => mmOf(st, src, p, m) > 0));
  const openMonths = months.filter((m) => isOpenMonth(m) && list.some((p) => mmOf(st, src, p, m) > 0));
  const scope = division === ALL ? 'Toàn công ty' : `Khối ${division}`;

  // Tháng đã chốt mà số giờ / định mức đổi sau ver mới nhất ⇒ cần chốt ver mới
  const staleOf = (m: string) => {
    const v = latestVer(st, m);
    if (!v) return null;
    const jira = projects.filter(isAllocatable).some((p) => mmOf(st, src, p, m) !== liveMmOf(src, p, m));
    const rate = cfoRateOf(st, m) !== v.rate;
    return jira || rate ? { v, jira, rate } : null;
  };
  const stale = months.map((m) => [m, staleOf(m)] as const).filter((x) => x[1]);
  const openCell = (p: BizProject, m: string) => (canDetail ? setCell({ p, m }) : flash(denyMsg(role, 'viewWorklog'), 'error'));

  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  const stick1 = 'sticky left-0 z-[2]';
  const stick2 = 'sticky left-[64px] z-[2]';
  const stick3 = 'sticky left-[323px] z-[2] shadow-[1px_0_0_#cbd5e1]'; // 64 + 260, lùi 1px che khe viền
  const cellVal = (n: number) => (view === 'mm' ? mmText(n) : n ? vnd(n) : '');

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <Segmented
            options={[
              { key: 'mm', label: 'Số MM' },
              { key: 'vnd', label: 'CP phân bổ (VNĐ)' },
            ]}
            value={view}
            onChange={setView}
          />
        }
      >
        <FilterCell label="Năm">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${erp.input} w-auto`}>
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
      </FilterBar>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Tổng MM được phân bổ" value={mmText(totalMm) || '0'} sub={`${scope} · năm ${year}`} />
        <KpiBox label="Tổng CP quản lý phân bổ (VNĐ)" value={vnd(totalVnd)} valueText={vnd(totalVnd)} sub={`= Σ (MM × Định mức tháng) · ${scope}`} />
        <KpiBox label="Định mức bình quân (VNĐ / MM)" value={totalMm ? vnd(totalVnd / totalMm) : '—'} sub="= Tổng CP phân bổ ÷ Tổng MM (tháng có định mức)" />
        <KpiBox label="Số dự án có giờ log" value={list.length} sub={`${scope} · năm ${year}`} />
      </div>

      <p className="text-[12px] text-slate-600 bg-[#f5f8fc] border border-slate-200 rounded-[3px] px-3 py-2" data-testid="mm-formula">
        <b className="text-slate-700">Công thức:</b> <b>Số MM</b> của dự án trong tháng tính tự động từ số giờ log — NV nội bộ đọc thẳng <b>DB Jira</b>, NV staffing lấy <b>Quản lý staffing › Bảng chấm công</b> — = Σ theo nhân viên (<b>giờ NV log vào dự án</b> ÷{' '}
        <b>tổng giờ NV log trong tháng</b>, không phân biệt dự án) — mỗi NV có log là 1 MM, chia cho các dự án theo tỷ trọng giờ; giờ log vào <b>dự án nội bộ</b> (đào tạo,
        presale, quản lý khối…) vẫn tính vào tổng giờ của NV nhưng <b>không phân bổ</b>; giờ log vào mã con (mã sản xuất, bảo hành, thuê ngoài) tính về <b>mã tổng</b> của dự án. <b>CP quản lý phân bổ</b> = Số MM × <b>Định mức tháng</b> (VNĐ / MM, CFO nhập). Không nhập MM tay. Tháng đã chốt hiện số của <b>ver chốt mới nhất</b>; chỉ
        tháng đã chốt mới đẩy sang CP tài chính và Báo cáo hiệu quả dự án .
        {canDetail && <span className="text-[#1f5fa8]"> Bấm vào ô để xem giờ log từng nhân viên.</span>}
      </p>

      {missingRate.length > 0 && (
        <div className="flex items-center gap-2 text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[3px] px-3 py-2">
          <AlertTriangle size={14} className="shrink-0" />
          Tháng {missingRate.map(fmtMonth).join(', ')} đã có giờ log nhưng chưa có định mức ⇒ CP phân bổ chưa tính được (hiện "—"). CFO nhập định mức ở tab Định mức.
        </div>
      )}
      {stale.length > 0 && (
        <div className="flex items-center gap-2 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[3px] px-3 py-2" data-testid="stale-warn">
          <AlertTriangle size={14} className="shrink-0" />
          <span>
            Đã thay đổi sau ver chốt mới nhất:{' '}
            {stale.map(([m, x]) => `${fmtMonth(m)} (v${x!.v.no}: ${[x!.jira && 'số giờ log', x!.rate && 'định mức'].filter(Boolean).join(' + ')})`).join(', ')} — số áp dụng vẫn theo ver
            đã chốt; Kế toán chốt ver mới (bấm biểu tượng khoá ở đầu cột tháng) để cập nhật.
          </span>
        </div>
      )}
      {openMonths.length > 0 && (
        <div className="flex items-center gap-2 text-[12px] text-sky-800 bg-sky-50 border border-sky-200 rounded-[3px] px-3 py-2">
          <Clock size={14} className="shrink-0" />
          Tháng {openMonths.map(fmtMonth).join(', ')} chưa kết thúc — nhân viên còn log giờ nên số MM là tạm tính (số giờ hiện tại), chỉ hiện ở màn này; chốt được sau khi hết tháng.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
        ĐVT: {view === 'mm' ? 'MM (man-month)' : 'VNĐ'}
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex items-center justify-center w-4 h-3 bg-slate-100 border border-slate-300">
            <Lock size={8} className="text-slate-400" />
          </span>
          tháng đã chốt — số theo ver mới nhất (v1, v2…)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-4 h-3 bg-sky-50 border border-sky-200 inline-block" /> tháng chưa kết thúc — tạm tính
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-4 h-3 bg-amber-50 border border-amber-200 inline-block" /> sau ngày đóng / kết thúc dự kiến — vẫn có giờ log
        </span>
      </div>

      <div className="overflow-auto max-h-[600px] border border-slate-300 bg-white" data-testid="mgmt-alloc-table">
        <table className={erp.table}>
          <thead className="sticky top-0 z-[3]">
            <tr>
              <th rowSpan={2} className={`${th} ${stick1} text-left border-t-0 border-l-0 w-[64px] min-w-[64px]`}>
                Khối
              </th>
              <th rowSpan={2} className={`${th} ${stick2} text-left border-t-0 w-[260px] min-w-[260px] max-w-[260px]`}>
                Dự án
              </th>
              <th rowSpan={2} className={`${th} ${stick3} text-left border-t-0 w-[156px] min-w-[156px]`}>
                Trạng thái
              </th>
              {months.map((m) => {
                const v = latestVer(st, m);
                const old = !!staleOf(m);
                return (
                  <th key={m} className={`${th} border-t-0 text-center min-w-[92px]`}>
                    <div className="flex items-center justify-center gap-1">
                      T{m.slice(5)}
                      <button
                        type="button"
                        onClick={() => setVerM(m)}
                        title={v ? `Đã chốt v${v.no} (${dmyhm(v.at)})${old ? ' — đã thay đổi sau lần chốt' : ''} — bấm xem lịch sử ver / chốt ver mới` : 'Chưa chốt — bấm để chốt số / xem'}
                        className={`inline-flex items-center gap-0.5 px-0.5 rounded-[2px] cursor-pointer hover:bg-white ${v ? (old ? 'text-amber-600' : 'text-[#1f5fa8]') : 'text-slate-400'}`}
                        data-testid={`lock-${m}`}
                      >
                        {v ? <Lock size={11} /> : <LockOpen size={11} />}
                        {v && <span className="text-[10px] font-bold">v{v.no}</span>}
                      </button>
                    </div>
                  </th>
                );
              })}
              <th rowSpan={2} className={`${th} border-t-0 border-r-0 text-right min-w-[110px]`}>
                Cả năm
              </th>
            </tr>
            <tr>
              {months.map((m) => {
                const r = rateOf(st, m);
                return (
                  <th key={m} className={`${th} text-right font-normal text-[11px] ${r === null ? '!text-rose-600' : '!text-slate-500'}`} title="Định mức tháng (VNĐ / MM)">
                    {r === null ? 'Chưa có ĐM' : vnd(r)}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {khois.map((k) => {
              const rows = list.filter((p) => p.division === k);
              return (
                <React.Fragment key={k}>
                  {rows.map((p, i) => {
                    const yearMm = roundMm(months.reduce((a, m) => a + mmOf(st, src, p, m), 0));
                    const yearVnd = months.reduce((a, m) => a + (allocOf(st, src, p, m) ?? 0), 0);
                    return (
                      <tr key={p.id} className={`${erp.tr} group`}>
                        {i === 0 && (
                          <td rowSpan={rows.length} className={`${td} ${stick1} bg-white border-l-0 align-top font-semibold text-[#1e3a5f]`}>
                            {k}
                          </td>
                        )}
                        <td className={`${td} ${stick2} bg-white group-hover:bg-[#eaf2fc] w-[260px] min-w-[260px] max-w-[260px] truncate`} title={`${p.masterCode} — ${p.name}\nThời gian thực hiện: ${dmy(p.startDate)} → ${p.closedAt ? `đóng ${dmy(p.closedAt)}` : dmy(p.endDate)}`}>
                          <button type="button" onClick={() => onOpenProject(p.id)} className={`${erp.code} font-semibold hover:underline cursor-pointer`} title="Xem CP quản lý phân bổ riêng của dự án">
                            {p.masterCode}
                          </button>{' '}
                          <span className="text-slate-600">{p.name}</span>
                        </td>
                        <td className={`${td} ${stick3} bg-white group-hover:bg-[#eaf2fc]`}>
                          <ProjectStatus p={p} />
                        </td>
                        {months.map((m) => {
                          const locked = isLocked(st, m);
                          const open = isOpenMonth(m);
                          const mm = mmOf(st, src, p, m);
                          const live = liveMmOf(src, p, m);
                          const drift = locked && mm !== live;
                          const alloc = allocOf(st, src, p, m);
                          const after = mm > 0 ? afterPeriodNote(p, m) : null;
                          const valueText = view === 'mm' ? mmText(mm) : mm > 0 && alloc === null ? '—' : cellVal(alloc ?? 0);
                          const tip = [
                            `${p.masterCode} · ${fmtMonth(m)}: ${mmText(mm) || 0} MM${alloc !== null ? ` × ${vnd(rateOf(st, m)!)} = ${vnd(alloc)} VNĐ` : ' — chưa có định mức'}`,
                            locked && `Đã chốt v${latestVer(st, m)!.no} — số giờ lúc chốt ${dmyhm(latestVer(st, m)!.at)}.`,
                            drift && `Số giờ đã đổi sau khi chốt: hiện tính ra ${mmText(live) || 0} MM — Kế toán chốt ver mới để cập nhật.`,
                            !locked && 'Chưa chốt — tạm tính từ số giờ hiện tại, chưa đẩy sang CP tài chính / Báo cáo.',
                            open && 'Tháng chưa kết thúc.',
                            after,
                            mm > 0 && (canDetail ? 'Bấm để xem giờ log từng nhân viên.' : denyMsg(role, 'viewWorklog')),
                          ]
                            .filter(Boolean)
                            .join('\n');
                          return (
                            <td
                              key={m}
                              onClick={mm > 0 ? () => openCell(p, m) : undefined}
                              className={`${num} ${mm > 0 ? 'cursor-pointer hover:underline' : ''} ${locked ? 'bg-slate-100 text-slate-600' : open ? 'bg-sky-50 text-slate-500 italic' : after ? 'bg-amber-50' : ''} ${view === 'vnd' && mm > 0 && alloc === null ? '!text-rose-600' : ''}`}
                              title={tip}
                              data-testid={`mm-${p.masterCode}-${m}`}
                            >
                              {locked ? (
                                <span className="flex items-center justify-between gap-1">
                                  <Lock size={10} className="text-slate-300 shrink-0" />
                                  {drift && <AlertTriangle size={10} className="text-amber-500 shrink-0" />}
                                  {valueText}
                                </span>
                              ) : (
                                valueText
                              )}
                            </td>
                          );
                        })}
                        <td className={`${num} border-r-0 font-semibold`}>{view === 'mm' ? mmText(yearMm) || '0' : vnd(yearVnd)}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-[#eef3f9] font-semibold text-[#1e3a5f]">
                    <td className={`${td} ${stick1} bg-[#eef3f9] border-l-0`} />
                    <td className={`${td} ${stick2} bg-[#eef3f9]`}>Cộng khối {k}</td>
                    <td className={`${td} ${stick3} bg-[#eef3f9]`} />
                    {months.map((m) => (
                      <td key={m} className={num}>
                        {view === 'mm' ? mmText(sumMm(rows, [m])) : cellVal(sumVnd(rows, [m]))}
                      </td>
                    ))}
                    <td className={`${num} border-r-0`}>{view === 'mm' ? mmText(sumMm(rows, months)) || '0' : vnd(sumVnd(rows, months))}</td>
                  </tr>
                </React.Fragment>
              );
            })}
            {!list.length && (
              <tr>
                <td colSpan={months.length + 4} className={`${erp.td} border-x-0 text-center text-slate-400 py-8`}>
                  Không có dự án nào có giờ log trong phạm vi đang lọc.
                </td>
              </tr>
            )}
          </tbody>
          {list.length > 0 && (
            <tfoot className="sticky bottom-0 z-[3]">
              <tr className={erp.totalRow}>
                <td className={`${td} ${stick1} bg-[#fff6d6] border-l-0`} />
                <td className={`${td} ${stick2} bg-[#fff6d6]`}>Tổng cộng — {scope}</td>
                <td className={`${td} ${stick3} bg-[#fff6d6]`} />
                {months.map((m) => (
                  <td key={m} className={num}>
                    {view === 'mm' ? mmText(sumMm(list, [m])) : cellVal(sumVnd(list, [m]))}
                  </td>
                ))}
                <td className={`${num} border-r-0`}>{view === 'mm' ? mmText(totalMm) || '0' : vnd(totalVnd)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {!ownDiv && <ReconcilePanel months={months} src={src} projects={projects} />}

      <AnimatePresence>
        {cell && <WorklogModal key="wl" p={cell.p} month={cell.m} src={src} onClose={() => setCell(null)} />}
        {verM && <VersionModal key="ver" month={verM} role={role} src={src} projects={projects} ownDiv={ownDiv} flash={flash} onClose={() => setVerM(null)} />}
      </AnimatePresence>
    </div>
  );
};

/** Đối soát MM theo tháng: NV có log = tổng MM toàn công ty = MM dự án kinh doanh + MM dự án nội bộ (không phân bổ) + MM mã không khớp dự án (không phân bổ). */
const ReconcilePanel: React.FC<{ months: string[]; src: MmSource; projects: BizProject[] }> = ({ months, src, projects }) => {
  const st = useMgmtAlloc();
  const ps = projects.filter(isAllocatable);
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  const rows = months.map((m) => {
    const idx = idxFor(st, src, m);
    const emp = idx.employees(m);
    const prj = roundMm(ps.reduce((a, p) => a + mmOf(st, src, p, m), 0));
    const nbList = idx.unalloc(m).filter((x) => x.internal);
    const nb = roundMm(nbList.reduce((a, x) => a + x.mm, 0));
    const un = idx.unalloc(m).filter((x) => !x.internal);
    const unMm = roundMm(un.reduce((a, x) => a + x.mm, 0));
    return { m, emp, empJira: idx.employees(m, 'jira'), empStaff: idx.employees(m, 'staffing'), prj, nb, nbList, un, unMm, diff: roundMm(emp - prj - nb - unMm) };
  });
  const line = (label: string, hint: string, v: (r: (typeof rows)[number]) => React.ReactNode, cls = '', tid?: string) => (
    <tr className={cls} data-testid={tid}>
      <td className={`${td} border-l-0`}>
        <div className="font-semibold text-slate-800">{label}</div>
        <div className="text-[10.5px] text-slate-400">{hint}</div>
      </td>
      {rows.map((r) => (
        <td key={r.m} className={num}>
          {v(r)}
        </td>
      ))}
    </tr>
  );
  return (
    <Panel collapsible title="Đối soát MM theo tháng — toàn công ty" icon={Scale} noPad footer="Mỗi nhân viên có log trong tháng = 1 MM. NV đổi loại giữa tháng (staffing ↔ nội bộ) tách giờ theo ngày và được đếm ở cả 2 dòng nguồn. Chênh lệch chỉ do làm tròn 2 số lẻ theo từng dự án. Tháng đã chốt: số giờ của ver chốt mới nhất; chưa chốt: số giờ hiện tại.">
      <div className="overflow-x-auto">
        <table className={erp.table} data-testid="mm-reconcile">
          <thead>
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0 min-w-[260px]`}>Chỉ tiêu</th>
              {months.map((m) => (
                <th key={m} className={`${th} text-right border-t-0 min-w-[76px]`}>
                  T{m.slice(5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {line('Nhân viên có log (= tổng MM)', 'Số NV có giờ log trong tháng', (r) => r.emp || '', 'font-semibold', 'rc-emp')}
            {line('  · NV nội bộ — Jira', 'Giờ log đọc thẳng DB Jira', (r) => r.empJira || '', 'text-slate-600', 'rc-emp-jira')}
            {line('  · NV staffing — Bảng chấm công', 'Quản lý staffing › Bảng chấm công', (r) => r.empStaff || '', 'text-slate-600', 'rc-emp-staff')}
            {line('MM vào dự án kinh doanh', 'Cộng cột tháng ở bảng phân bổ (các khối)', (r) => mmText(r.prj), '', 'rc-prj')}
            {line(
              'MM vào dự án nội bộ',
              'Đào tạo, presale, quản lý khối… — không phân bổ',
              (r) => <span title={r.nbList.map((x) => `${x.code} — ${x.name}: ${hrs(x.hours)} giờ ≈ ${mmText(roundMm(x.mm))} MM`).join('\n')}>{mmText(r.nb)}</span>,
              '',
              'rc-nb',
            )}
            {line(
              'MM vào mã không khớp dự án nào',
              'Mã sai / chưa có trong danh sách dự án — không phân bổ, cần kiểm tra',
              (r) => <span title={r.un.map((x) => `${x.code} — ${x.name}: ${hrs(x.hours)} giờ ≈ ${mmText(roundMm(x.mm))} MM`).join('\n')}>{mmText(r.unMm)}</span>,
              '',
              'rc-un',
            )}
            {line('Chênh lệch làm tròn', '= NV có log − 3 dòng trên', (r) => (r.diff ? mmText(r.diff) : r.emp ? '0' : ''), 'text-slate-500')}
          </tbody>
        </table>
      </div>
    </Panel>
  );
};

/** Chi tiết giờ log của 1 dự án trong 1 tháng — từng NV góp bao nhiêu MM. */
const WorklogModal: React.FC<{ p: BizProject; month: string; src: MmSource; onClose: () => void }> = ({ p, month, src, onClose }) => {
  const st = useMgmtAlloc();
  const ver = latestVer(st, month);
  const rows = idxFor(st, src, month).detail(p.id, month);
  const exact = rows.reduce((a, r) => a + r.ratio, 0);
  const live = liveMmOf(src, p, month);
  const mm = mmOf(st, src, p, month);
  const locked = !!ver;
  const rate = rateOf(st, month);
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onClick={onClose}>
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 12, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-white border border-slate-300 rounded-[4px] shadow-xl overflow-hidden text-[13px]"
        data-testid="worklog-modal"
      >
        <header className="flex items-center justify-between px-4 h-10 bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300 shrink-0">
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">
            Giờ log tính MM — <span className={erp.code}>{p.masterCode}</span> {p.name} · tháng {fmtMonth(month)}
            <span className="ml-2 font-normal text-slate-500" data-testid="wl-ver">
              {ver ? `· số theo v${ver.no} (chốt ${dmyhm(ver.at)})` : '· chưa chốt — số giờ hiện tại'}
            </span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3 overflow-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            <KpiBox label="Nhân viên có log vào dự án" value={rows.length} />
            <KpiBox label="Giờ log vào dự án" value={hrs(rows.reduce((a, r) => a + r.hours, 0))} />
            <KpiBox label="Số MM" value={<span data-testid="wl-mm">{mmText(mm) || '0'}</span>} sub={`= Σ tỷ lệ ${ratioText(exact)} → làm tròn 2 số lẻ`} />
            <KpiBox label="CP quản lý phân bổ (VNĐ)" value={rate === null ? '—' : vnd(Math.round(mm * rate))} sub={rate === null ? 'Chưa có định mức' : `= ${mmText(mm) || 0} × ${vnd(rate)}`} />
          </div>
          {locked && mm !== live && (
            <div className="flex items-center gap-2 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[3px] px-3 py-2">
              <AlertTriangle size={14} className="shrink-0" />
              v{ver!.no} chốt {mmText(mm) || 0} MM. Số giờ hiện tại tính ra {mmText(live) || 0} MM (có giờ log thêm / sửa sau lúc chốt) — Kế toán chốt ver mới để cập nhật.
            </div>
          )}
          {isOpenMonth(month) && (
            <div className="flex items-center gap-2 text-[12px] text-sky-800 bg-sky-50 border border-sky-200 rounded-[3px] px-3 py-2">
              <Clock size={14} className="shrink-0" />
              Tháng chưa kết thúc — số giờ và MM đang tạm tính.
            </div>
          )}
          <table className={`${erp.table} border border-slate-300`} data-testid="wl-table">
            <thead>
              <tr>
                <th className={`${th} text-left`}>Nhân viên</th>
                <th className={`${th} text-left`}>Khối</th>
                <th className={`${th} text-left`}>Nguồn giờ</th>
                <th className={`${th} text-left`}>Mã đã log</th>
                <th className={`${th} text-right`}>Giờ log vào dự án (A)</th>
                <th className={`${th} text-right`}>Tổng giờ log trong tháng (B)</th>
                <th className={`${th} text-right`}>MM = A ÷ B</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r) => (
                <tr key={`${r.empId}|${r.code}`} className={erp.tr}>
                  <td className={td}>
                    {r.empName} <span className="text-slate-400 text-[11px]">({r.empId})</span>
                  </td>
                  <td className={td}>{r.empDivision}</td>
                  <td className={td}>
                    {r.source === 'staffing' ? (
                      <Tag cls="bg-violet-50 text-violet-700 border-violet-200">Bảng chấm công staffing</Tag>
                    ) : (
                      <Tag cls="bg-sky-50 text-sky-700 border-sky-200">Jira</Tag>
                    )}
                  </td>
                  <td className={`${td} ${erp.code}`}>{r.code}</td>
                  <td className={num}>{hrs(r.hours)}</td>
                  <td className={`${num} text-slate-600`} title="Tổng giờ NV log trong tháng vào mọi dự án / mã (kể cả dự án nội bộ)">
                    {hrs(r.total)}
                  </td>
                  <td className={`${num} font-semibold`}>{ratioText(r.ratio)}</td>
                </tr>
              )} />
              {!rows.length && (
                <tr>
                  <td colSpan={7} className={`${erp.td} text-center text-slate-400 py-6`}>
                    Không có giờ log vào dự án trong tháng này.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={td} colSpan={4}>
                    Cộng
                  </td>
                  <td className={num}>{hrs(rows.reduce((a, r) => a + r.hours, 0))}</td>
                  <td className={num} />
                  <td className={num}>{ratioText(exact)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          <p className="text-[11.5px] text-slate-500">
            Nguồn: NV nội bộ — số giờ đọc thẳng từ DB Jira; NV staffing — Quản lý staffing › Bảng chấm công (HR khai). Cộng theo nhân viên × mã × tháng
            {ver ? ` — tại thời điểm chốt v${ver.no}` : ''}. Tổng giờ (B) gồm mọi mã NV đã log trong tháng, kể cả dự án khác và dự án nội bộ. Giờ log vào mã con
            (mã sản xuất, bảo hành, thuê ngoài) tính về mã tổng của dự án.
          </p>
        </div>
        <footer className="flex justify-end px-4 py-2.5 border-t border-slate-200 bg-slate-50 shrink-0">
          <Btn onClick={onClose}>Đóng</Btn>
        </footer>
      </motion.div>
    </motion.div>
  );
};

/** Lịch sử ver chốt của 1 tháng + chốt ver mới (Kế toán). So MM từng dự án giữa các ver và số giờ hiện tại. */
const VersionModal: React.FC<{ month: string; role: MgmtRole; src: MmSource; projects: BizProject[]; ownDiv: string | null; flash: Flash; onClose: () => void }> = ({
  month,
  role,
  src,
  projects,
  ownDiv,
  flash,
  onClose,
}) => {
  const st = useMgmtAlloc();
  const vers = versionsOf(st, month);
  const last = vers[vers.length - 1] as MgmtVersion | undefined;
  const ps = projects.filter(isAllocatable).filter((p) => !ownDiv || p.division === ownDiv);
  const canLock = can(st, role, 'lockMonth');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const cfo = cfoRateOf(st, month);
  const verMm = (v: MgmtVersion, p: BizProject) => verMmOf(src, v, p, month);
  const sumOf = (f: (p: BizProject) => number) => roundMm(ps.reduce((a, p) => a + f(p), 0));
  const liveTotal = sumOf((p) => liveMmOf(src, p, month));
  const rows = ps
    .map((p) => ({ p, vs: vers.map((v) => verMm(v, p)), live: liveMmOf(src, p, month) }))
    .filter((r) => r.live > 0 || r.vs.some((x) => x > 0))
    .sort((a, b) => a.p.division.localeCompare(b.p.division) || a.p.masterCode.localeCompare(b.p.masterCode));
  // Dự án có MM khác nhau giữa các ver / số giờ hiện tại
  const changed = rows.filter((r) => new Set([...r.vs, r.live]).size > 1);
  const liveDiff = rows.filter((r) => last && r.live !== r.vs[r.vs.length - 1]);
  const [onlyChanged, setOnlyChanged] = useState(changed.length > 0);
  const shown = onlyChanged ? changed : rows;
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  const doLock = () => {
    const e = lockMonth(month, role, reason, src, projects);
    if (e) return setErr(e);
    flash(`Đã chốt số tháng ${fmtMonth(month)} — v${(last?.no ?? 0) + 1} (số giờ Jira + bảng chấm công staffing lúc này). CP tài chính và Báo cáo hiệu quả dự án dùng ver mới.`);
    onClose();
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onClick={onClose}>
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 12, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white border border-slate-300 rounded-[4px] shadow-xl overflow-hidden text-[13px]"
        data-testid="ver-modal"
      >
        <header className="flex items-center justify-between px-4 h-10 bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300 shrink-0">
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">
            Chốt số CP quản lý phân bổ — tháng {fmtMonth(month)}
            <span className="ml-2 font-normal text-slate-500">{last ? `· áp dụng v${last.no}` : '· chưa chốt'}</span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3 overflow-auto">
          <table className={`${erp.table} border border-slate-300`} data-testid="ver-table">
            <thead>
              <tr>
                <th className={`${th} text-left`}>Ver</th>
                <th className={`${th} text-left`}>Thời điểm chốt (lấy số giờ)</th>
                <th className={`${th} text-left`}>Người chốt</th>
                <th className={`${th} text-right`}>Tổng MM{ownDiv ? ` (khối ${ownDiv})` : ''}</th>
                <th className={`${th} text-right`}>Định mức</th>
                <th className={`${th} text-right`}>CP phân bổ (VNĐ)</th>
                <th className={`${th} text-left`}>Lý do</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={[...vers].reverse()} render={(v) => {
                const mm = sumOf((p) => verMm(v, p));
                const cp = ps.reduce((a, p) => a + Math.round(verMm(v, p) * v.rate), 0);
                const cur = v === last;
                return (
                  <tr key={v.no} className={`${erp.tr} ${cur ? '!bg-[#eaf2fc]' : 'text-slate-500'}`} data-testid={`ver-row-${v.no}`}>
                    <td className={`${td} font-bold`}>
                      v{v.no} {cur && <Tag cls="bg-[#1f5fa8] text-white border-[#1f5fa8]">Đang áp dụng</Tag>}
                    </td>
                    <td className={td}>{dmyhm(v.at)}</td>
                    <td className={td}>{v.by}</td>
                    <td className={num}>{mmText(mm) || '0'}</td>
                    <td className={num}>{vnd(v.rate)}</td>
                    <td className={`${num} font-semibold`}>{vnd(cp)}</td>
                    <td className={`${erp.td} max-w-[280px]`}>{v.reason || (v.no === 1 ? 'Chốt lần đầu' : '')}</td>
                  </tr>
                );
              }} />
              <tr className="bg-sky-50 italic text-slate-600" data-testid="ver-live">
                <td className={td}>Số giờ hiện tại</td>
                <td className={td}>chưa chốt — tạm tính</td>
                <td className={td} />
                <td className={num}>{mmText(liveTotal) || '0'}</td>
                <td className={num}>{cfo === null ? <span className="text-rose-600">Chưa có</span> : vnd(cfo)}</td>
                <td className={num}>{cfo === null ? '—' : vnd(ps.reduce((a, p) => a + Math.round(liveMmOf(src, p, month) * cfo), 0))}</td>
                <td className={erp.td}>
                  {last && (liveDiff.length || cfo !== last.rate)
                    ? `Khác v${last.no}: ${[liveDiff.length && `${liveDiff.length} dự án đổi MM`, cfo !== last.rate && 'định mức'].filter(Boolean).join(', ')}`
                    : last
                      ? `Trùng v${last.no}`
                      : ''}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-[#1e3a5f]">MM từng dự án theo ver</span>
            {last && (
              <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
                <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
                Chỉ dự án có MM thay đổi giữa các ver / số giờ hiện tại ({changed.length})
              </label>
            )}
          </div>
          <div className="overflow-auto max-h-[280px] border border-slate-300">
            <table className={erp.table} data-testid="ver-cmp">
              <thead className="sticky top-0 z-[1]">
                <tr>
                  <th className={`${th} text-left border-t-0 border-l-0`}>Dự án</th>
                  {vers.map((v) => (
                    <th key={v.no} className={`${th} text-right border-t-0`}>
                      v{v.no}
                    </th>
                  ))}
                  <th className={`${th} text-right border-t-0`}>Số giờ hiện tại</th>
                  {last && <th className={`${th} text-right border-t-0 border-r-0`}>Chênh so v{last.no}</th>}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={shown} render={(r) => {
                  const d = last ? roundMm(r.live - r.vs[r.vs.length - 1]) : 0;
                  return (
                    <tr key={r.p.id} className={erp.tr}>
                      <td className={`${td} border-l-0`}>
                        <span className={`${erp.code} font-semibold`}>{r.p.masterCode}</span> <span className="text-slate-600">{r.p.name}</span>
                      </td>
                      {r.vs.map((x, i) => (
                        <td key={i} className={`${num} ${i > 0 && x !== r.vs[i - 1] ? 'font-bold text-[#1f5fa8]' : ''}`}>
                          {mmText(x) || '0'}
                        </td>
                      ))}
                      <td className={`${num} italic text-slate-600`}>{mmText(r.live) || '0'}</td>
                      {last && <td className={`${num} border-r-0 ${d ? 'text-amber-700 font-semibold' : 'text-slate-300'}`}>{d ? (d > 0 ? `+${mmText(d)}` : `−${mmText(-d)}`) : '0'}</td>}
                    </tr>
                  );
                }} />
                {!shown.length && (
                  <tr>
                    <td colSpan={vers.length + 3} className={`${erp.td} border-x-0 text-center text-slate-400 py-5`}>
                      {onlyChanged ? 'Không có dự án nào đổi MM giữa các ver.' : 'Không có giờ log vào dự án trong tháng.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border border-slate-300 rounded-[3px] p-3 bg-[#f7f9fc] space-y-2" data-testid="ver-lock">
            <div className="text-[12px] font-bold text-[#1e3a5f]">Chốt số {last ? `ver mới (v${last.no + 1})` : 'lần đầu (v1)'}</div>
            {!canLock ? (
              <p className="text-[12px] text-slate-600">{denyMsg(role, 'lockMonth')} Chỉ xem lịch sử ver.</p>
            ) : isOpenMonth(month) ? (
              <p className="text-[12px] text-sky-800">Tháng chưa kết thúc — nhân viên còn log giờ, chưa chốt được.</p>
            ) : (
              <>
                <p className="text-[12px] text-slate-600">
                  Lấy số giờ log — Jira (NV nội bộ) + bảng chấm công staffing (NV staffing) — <b>tại thời điểm bấm chốt</b>, lưu thành v{(last?.no ?? 0) + 1} kèm định mức {cfo === null ? <b className="text-rose-600">(chưa có)</b> : <b>{vnd(cfo)}</b>}. Ver
                  mới thay số áp dụng cho CP tài chính và Báo cáo hiệu quả dự án; {last ? `v${last.no} và các ver cũ giữ nguyên để đối chiếu.` : 'chốt lại sau này sẽ tạo ver mới.'}
                </p>
                {last && (
                  <FormRow label="Lý do chốt lại" required error={err}>
                    <textarea
                      value={reason}
                      onChange={(e) => (setReason(e.target.value), setErr(''))}
                      rows={2}
                      placeholder="VD: Bổ sung giờ log bù trên Jira / HR sửa bảng chấm công staffing sau ngày chốt"
                      className={`${erp.inputFull} h-auto py-1.5`}
                      data-testid="ver-reason"
                    />
                  </FormRow>
                )}
                {!last && err && <p className="text-[12px] text-rose-600">{err}</p>}
              </>
            )}
          </div>
        </div>
        <footer className="flex justify-end gap-1.5 px-4 py-2.5 border-t border-slate-200 bg-slate-50 shrink-0">
          <Btn onClick={onClose}>Đóng</Btn>
          {canLock && !isOpenMonth(month) && (
            <Btn variant="primary" icon={Lock} onClick={doLock} data-testid="ver-lock-btn">
              Chốt số → v{(last?.no ?? 0) + 1}
            </Btn>
          )}
        </footer>
      </motion.div>
    </motion.div>
  );
};

// ==========================================================================
// Tab 2 — Theo dự án: CP quản lý phân bổ riêng của 1 dự án theo từng tháng + luỹ kế
// ==========================================================================
/** Dãy tháng 'YYYY-MM' từ `from` đến `to` (tính cả 2 đầu). */
const monthRange = (from: string, to: string) => {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m === 12 ? ((m = 1), y++) : m++;
  }
  return out;
};
const FIRST_MONTH = `${YEARS[YEARS.length - 1]}-01`;
const LAST_MONTH = `${YEARS[0]}-12`;

const ProjectTab: React.FC<{ role: MgmtRole; projectId: string; onProjectChange: (id: string) => void; flash: Flash }> = ({ role, projectId, onProjectChange, flash }) => {
  const { st, src, projects } = useMgmtMm();
  const ownDiv = viewDivision(st, role);
  const all = useMemo(
    () =>
      projects
        .filter(isAllocatable)
        .filter((x) => !ownDiv || x.division === ownDiv)
        .sort((a, b) => a.division.localeCompare(b.division) || a.masterCode.localeCompare(b.masterCode)),
    [projects, ownDiv],
  );
  const p = all.find((x) => x.id === projectId) || all[0];
  const [period, setPeriod] = useState<'all' | string>('all');
  const [division, setDivision] = useState(p?.division || DIVISIONS[0]);
  const [cell, setCell] = useState<string | null>(null);
  if (!p) return <p className="text-slate-500 text-[12px]">Chưa có dự án nào được cấp mã{ownDiv ? ` trong khối ${ownDiv}` : ''}.</p>;
  const khoiList = all.filter((x) => x.division === division);
  const canDetail = can(st, role, 'viewWorklog');

  // Kỳ xem: từ tháng bắt đầu dự án đến tháng cuối có giờ log hoặc tháng kết thúc (không quá tháng hiện tại)
  const now = new Date().toISOString().slice(0, 7);
  const start = p.startDate.slice(0, 7) > FIRST_MONTH ? p.startDate.slice(0, 7) : FIRST_MONTH;
  const cap = now < LAST_MONTH ? now : LAST_MONTH;
  const lastMm = start <= cap ? monthRange(start, cap).filter((m) => mmOf(st, src, p, m) > 0).pop() || '' : '';
  const planEnd = (p.closedAt || p.endDate || cap).slice(0, 7);
  const end = [planEnd < cap ? planEnd : cap, lastMm].sort().pop()!;
  const life = start <= end ? monthRange(start, end) : [];
  const years = [...new Set(life.map((m) => m.slice(0, 4)))];
  const months = period === 'all' ? life : life.filter((m) => m.startsWith(period));

  const rows = months.map((m) => {
    const d = idxFor(st, src, m).detail(p.id, m);
    return { m, emp: new Set(d.map((x) => x.empId)).size, hours: d.reduce((a, x) => a + x.hours, 0), mm: mmOf(st, src, p, m), rate: rateOf(st, m), alloc: allocOf(st, src, p, m) };
  });
  const totalMm = roundMm(rows.reduce((a, r) => a + r.mm, 0));
  const totalVnd = rows.reduce((a, r) => a + (r.alloc ?? 0), 0);
  const allocMonths = rows.filter((r) => r.mm > 0).length;
  const noRate = rows.filter((r) => r.mm > 0 && r.rate === null).map((r) => r.m);
  const periodText = period === 'all' ? `cả vòng đời (${fmtMonth(start)} → ${fmtMonth(end)})` : `năm ${period}`;

  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  let cum = 0;

  return (
    <div className="space-y-3">
      <FilterBar
        right={
          <Btn icon={FileDown} onClick={() => flash(`Prototype: xuất Excel CP quản lý phân bổ của ${p.masterCode} — ${periodText} (kèm giờ log theo nhân viên).`)}>
            Xuất Excel dự án
          </Btn>
        }
      >
        <FilterCell label="Khối">
          <select
            value={division}
            onChange={(e) => {
              setDivision(e.target.value);
              const first = all.find((x) => x.division === e.target.value);
              if (first) onProjectChange(first.id);
            }}
            className={`${erp.input} w-auto`}
          >
            {(ownDiv ? [ownDiv] : DIVISIONS).map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </FilterCell>
        <FilterCell label="Dự án">
          <select value={p.id} onChange={(e) => onProjectChange(e.target.value)} className={`${erp.input} w-80`} data-testid="prj-pick">
            {!khoiList.some((x) => x.id === p.id) && <option value={p.id}>{p.masterCode} — {p.name}</option>}
            {khoiList.map((x) => (
              <option key={x.id} value={x.id}>
                {x.masterCode} — {x.name}
              </option>
            ))}
          </select>
        </FilterCell>
        <FilterCell label="Kỳ xem">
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-white border border-slate-300 rounded-[4px] px-3 py-2 text-[12px]">
        <span>
          <span className={`${erp.code} font-bold text-[13px]`}>{p.masterCode}</span> <b className="text-slate-800 text-[13px]">{p.name}</b>
        </span>
        <span className="text-slate-500">
          Khối <b className="text-slate-700">{p.division}</b>
        </span>
        <span className="text-slate-500">
          Trạng thái <Tag cls="bg-slate-50 text-slate-600 border-slate-300">{bizStatusLabel(p.status)}</Tag>
        </span>
        <span className="text-slate-500">
          Thời gian thực hiện <b className="text-slate-700">{dmy(p.startDate)} → {p.closedAt ? `đóng ${dmy(p.closedAt)}` : p.endDate ? dmy(p.endDate) : 'không thời hạn'}</b>
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="prj-kpis">
        <KpiBox label="Tổng MM được phân bổ" value={mmText(totalMm) || '0'} sub={periodText} />
        <KpiBox label="CP quản lý phân bổ cho dự án (VNĐ)" value={<span data-testid="prj-total">{vnd(totalVnd)}</span>} valueText={vnd(totalVnd)} sub="= Σ (MM tháng × Định mức tháng)" />
        <KpiBox label="Định mức bình quân (VNĐ / MM)" value={totalMm ? vnd(totalVnd / totalMm) : '—'} sub="= CP phân bổ ÷ Tổng MM (tháng có định mức)" />
        <KpiBox
          label="Số tháng có giờ log"
          value={allocMonths}
          tone={noRate.length ? 'bad' : 'neutral'}
          sub={noRate.length ? `${noRate.length} tháng chưa có định mức: ${noRate.map(fmtMonth).join(', ')}` : `/ ${months.length} tháng trong kỳ`}
        />
      </div>

      <div className="overflow-auto max-h-[560px] border border-slate-300 bg-white">
        <table className={erp.table} data-testid="prj-table">
          <thead className="sticky top-0 z-[1]">
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0`}>Tháng</th>
              <th className={`${th} text-right border-t-0`}>NV có log</th>
              <th className={`${th} text-right border-t-0`}>Giờ log vào dự án</th>
              <th className={`${th} text-right border-t-0 w-[110px]`}>Số MM</th>
              <th className={`${th} text-right border-t-0`}>Định mức (VNĐ / MM)</th>
              <th className={`${th} text-right border-t-0`}>CP quản lý phân bổ (VNĐ)</th>
              <th className={`${th} text-right border-t-0`}>Luỹ kế CP phân bổ</th>
              <th className={`${th} text-left border-t-0 border-r-0`}>Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {years
              .filter((y) => period === 'all' || y === period)
              .map((y) => {
                const yr = rows.filter((r) => r.m.startsWith(y));
                return (
                  <React.Fragment key={y}>
                    {yr.map((r) => {
                      cum += r.alloc ?? 0;
                      const locked = isLocked(st, r.m);
                      const open = isOpenMonth(r.m);
                      const drift = locked && r.mm !== liveMmOf(src, p, r.m);
                      const after = r.mm > 0 ? afterPeriodNote(p, r.m) : null;
                      const notes = [
                        locked && `Đã chốt v${latestVer(st, r.m)!.no}`,
                        !locked && !open && 'Chưa chốt — tạm tính',
                        drift && 'Số giờ đổi sau chốt',
                        open && 'Tạm tính — tháng chưa kết thúc',
                        after && (p.closedAt ? 'Sau ngày đóng' : 'Quá ngày kết thúc dự kiến'),
                        r.mm > 0 && r.rate === null && 'Chưa có định mức',
                      ].filter(Boolean);
                      return (
                        <tr key={r.m} className={`${erp.tr} ${after ? '!bg-amber-50' : open ? '!bg-sky-50' : ''}`}>
                          <td className={`${td} border-l-0 font-semibold text-[#1e3a5f]`}>{fmtMonth(r.m)}</td>
                          <td className={`${num} text-slate-600`}>{r.emp || ''}</td>
                          <td className={`${num} text-slate-600`}>{r.hours ? hrs(r.hours) : ''}</td>
                          <td
                            className={`${num} font-semibold ${r.mm > 0 ? 'cursor-pointer hover:underline text-[#1f5fa8]' : ''}`}
                            onClick={r.mm > 0 ? () => (canDetail ? setCell(r.m) : flash(denyMsg(role, 'viewWorklog'), 'error')) : undefined}
                            title={r.mm > 0 ? (canDetail ? 'Bấm để xem giờ log từng nhân viên' : denyMsg(role, 'viewWorklog')) : undefined}
                            data-testid={`prj-mm-${r.m}`}
                          >
                            {mmText(r.mm) || <span className="text-slate-300">0</span>}
                          </td>
                          <td className={`${num} ${r.rate === null ? 'text-rose-600' : 'text-slate-600'}`}>{r.rate === null ? 'Chưa có' : vnd(r.rate)}</td>
                          <td className={`${num} font-semibold`}>{r.mm > 0 && r.alloc === null ? <span className="text-rose-600">—</span> : vnd(r.alloc ?? 0)}</td>
                          <td className={`${num} text-slate-600`}>{vnd(cum)}</td>
                          <td className={`${td} border-r-0 text-[11.5px] text-slate-500`}>{notes.join(' · ')}</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-[#eef3f9] font-semibold text-[#1e3a5f]">
                      <td className={`${td} border-l-0`}>Cộng năm {y}</td>
                      <td className={td} />
                      <td className={num}>{hrs(yr.reduce((a, r) => a + r.hours, 0))}</td>
                      <td className={num}>{mmText(roundMm(yr.reduce((a, r) => a + r.mm, 0))) || '0'}</td>
                      <td className={td} />
                      <td className={num}>{vnd(yr.reduce((a, r) => a + (r.alloc ?? 0), 0))}</td>
                      <td className={td} />
                      <td className={`${td} border-r-0`} />
                    </tr>
                  </React.Fragment>
                );
              })}
            {!rows.length && (
              <tr>
                <td colSpan={8} className={`${erp.td} border-x-0 text-center text-slate-400 py-8`}>
                  Dự án chưa có tháng nào trong kỳ đang xem.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className={erp.totalRow}>
                <td className={`${td} border-l-0`}>Tổng {period === 'all' ? 'cả vòng đời' : `năm ${period}`}</td>
                <td className={td} />
                <td className={num}>{hrs(rows.reduce((a, r) => a + r.hours, 0))}</td>
                <td className={num}>{mmText(totalMm) || '0'}</td>
                <td className={`${num} text-slate-600`}>{totalMm ? `BQ ${vnd(totalVnd / totalMm)}` : ''}</td>
                <td className={num}>{vnd(totalVnd)}</td>
                <td className={td} />
                <td className={`${td} border-r-0`} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-[11.5px] text-slate-500">
        Số MM tháng = Σ theo nhân viên (giờ log vào dự án ÷ tổng giờ log của NV trong tháng; NV nội bộ: Jira, NV staffing: bảng chấm công staffing); tháng đã chốt theo ver mới nhất. CP quản lý phân bổ = MM × Định mức tháng (CFO nhập). Dòng nền vàng: tháng sau
        ngày đóng / kết thúc dự kiến vẫn có giờ log nên vẫn phân bổ; nền xanh: tháng chưa kết thúc, tạm tính.
      </p>
      <AnimatePresence>{cell && <WorklogModal key="wl" p={p} month={cell} src={src} onClose={() => setCell(null)} />}</AnimatePresence>
    </div>
  );
};

// ==========================================================================
// Tab 3 — Định mức (CFO)
// ==========================================================================
const RateTab: React.FC<{ role: MgmtRole; year: number; setYear: (y: number) => void; flash: Flash }> = ({ role, year, setYear, flash }) => {
  const { st, src, projects } = useMgmtMm();
  const months = monthsOf(year);
  const [edit, setEdit] = useState<string | null>(null);
  const ownDiv = viewDivision(st, role);
  const ps = useMemo(() => projects.filter(isAllocatable).filter((p) => !ownDiv || p.division === ownDiv), [projects, ownDiv]);
  const canRate = can(st, role, 'editRate');
  const th = `${erp.th} whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${td} ${erp.num}`;
  const yearLogs = st.logs.filter((l) => l.detail.includes(`/${year}`));

  return (
    <div className="space-y-3">
      <FilterBar>
        <FilterCell label="Năm">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${erp.input} w-auto`}>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </FilterCell>
        <span className="text-[12px] text-slate-500">
          {canRate ? 'Bấm "Sửa" để nhập định mức tháng. Tháng đã chốt: định mức mới áp dụng khi Kế toán chốt ver mới.' : `${denyMsg(role, 'editRate')} Chỉ xem.`}
          {ownDiv && <> Tổng MM / CP phân bổ chỉ tính khối {ownDiv}.</>}
        </span>
      </FilterBar>

      <Panel title="Định mức chi phí quản lý theo tháng" icon={Calculator} noPad footer="Định mức áp chung cho mọi dự án trong tháng. CP phân bổ tháng = Tổng MM tháng × Định mức áp dụng (tháng đã chốt: định mức lưu trong ver mới nhất).">
        <table className={erp.table}>
          <thead>
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0`}>Tháng</th>
              <th className={`${th} text-right border-t-0`}>Định mức CFO nhập (VNĐ / MM)</th>
              <th className={`${th} text-right border-t-0`}>Định mức áp dụng</th>
              <th className={`${th} text-right border-t-0`}>Tổng MM</th>
              <th className={`${th} text-right border-t-0`}>CP quản lý phân bổ (VNĐ)</th>
              <th className={`${th} text-left border-t-0`}>Trạng thái CP phân bổ</th>
              <th className={`${th} text-left border-t-0`}>Cập nhật</th>
              <th className={`${th} text-left border-t-0`}>Ghi chú</th>
              <th className={`${th} border-t-0 border-r-0`} />
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const r = st.rates[m];
              const v = latestVer(st, m);
              const locked = !!v;
              const applied = rateOf(st, m);
              const mm = roundMm(ps.reduce((a, p) => a + mmOf(st, src, p, m), 0));
              return (
                <tr key={m} className={erp.tr}>
                  <td className={`${td} border-l-0 font-semibold text-[#1e3a5f]`}>{fmtMonth(m)}</td>
                  <td className={`${num} font-bold`}>{r ? vnd(r.value) : <span className="text-rose-600 font-semibold">Chưa có</span>}</td>
                  <td className={`${num} ${v && r && r.value !== v.rate ? 'text-amber-700' : 'text-slate-600'}`} title={v && r && r.value !== v.rate ? `v${v.no} chốt với định mức ${vnd(v.rate)} — định mức mới chờ chốt ver mới` : undefined}>
                    {applied === null ? '—' : vnd(applied)}
                    {v && r && r.value !== v.rate && <AlertTriangle size={11} className="inline ml-1 -mt-0.5" />}
                  </td>
                  <td className={num}>{mmText(mm) || '0'}</td>
                  <td className={num}>{applied !== null ? vnd(Math.round(mm * applied)) : mm ? <span className="text-rose-600">—</span> : '0'}</td>
                  <td className={td}>
                    {locked ? (
                      <Tag cls="bg-[#eaf2fc] text-[#1f5fa8] border-[#b9d2ef]" icon={Lock}>
                        Đã chốt v{v!.no}
                      </Tag>
                    ) : (
                      <Tag cls="bg-amber-50 text-amber-700 border-amber-300" icon={LockOpen}>
                        Chưa chốt
                      </Tag>
                    )}
                  </td>
                  <td className={`${td} text-slate-600`}>{r ? `${r.by} · ${dmyhm(r.at)}` : '—'}</td>
                  <td className={`${td} text-slate-600 max-w-[280px] truncate`} title={r?.note}>
                    {r?.note || ''}
                  </td>
                  <td className={`${td} border-r-0`}>
                    {canRate && (
                      <button
                        type="button"
                        onClick={() => setEdit(m)}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1f5fa8] hover:underline cursor-pointer"
                        data-testid={`rate-edit-${m}`}
                      >
                        <PenLine size={12} /> {r ? 'Sửa' : 'Nhập'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel title="Nhật ký thay đổi" icon={History} noPad>
        <table className={erp.table}>
          <thead>
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0 w-[150px]`}>Thời điểm</th>
              <th className={`${th} text-left border-t-0 w-[90px]`}>Người thực hiện</th>
              <th className={`${th} text-left border-t-0 w-[150px]`}>Thao tác</th>
              <th className={`${th} text-left border-t-0 border-r-0`}>Nội dung</th>
            </tr>
          </thead>
          <tbody>
            <PagedRows rows={yearLogs} render={(l, i) => (
              <tr key={i} className={erp.tr}>
                <td className={`${td} border-l-0 text-slate-600`}>{dmyhm(l.at)}</td>
                <td className={td}>{l.by}</td>
                <td className={`${td} font-semibold`}>{l.action}</td>
                <td className={`${erp.td} border-r-0 text-slate-700`}>{l.detail}</td>
              </tr>
            )} />
            {!yearLogs.length && (
              <tr>
                <td colSpan={4} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                  Chưa có thay đổi trong năm {year}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>

      <AnimatePresence>
        {edit && (
          <RateModal
            key="rate-modal"
            month={edit}
            onClose={() => setEdit(null)}
            onSave={(value, note, fill) => {
              const err = setRate(edit, value, note, role, fill);
              if (err) return err;
              flash(`Đã lưu định mức tháng ${fmtMonth(edit)}: ${vnd(value)} VNĐ/MM${fill ? ' (áp cả các tháng sau còn trống)' : ''}${isLocked(st, edit) ? ` — tháng đã chốt v${latestVer(st, edit)!.no}, áp dụng khi Kế toán chốt ver mới` : ''}.`);
              setEdit(null);
              return null;
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

const RateModal: React.FC<{ month: string; onClose: () => void; onSave: (value: number, note: string, fill: boolean) => string | null }> = ({ month, onClose, onSave }) => {
  const st = useMgmtAlloc();
  const cur = st.rates[month];
  const [text, setText] = useState(cur ? vnd(cur.value) : '');
  const [note, setNote] = useState(cur?.note || '');
  const [fill, setFill] = useState(!cur);
  const [err, setErr] = useState('');
  const later = monthsOf(Number(month.slice(0, 4))).filter((m) => m > month && !st.rates[m]);
  const ver = latestVer(st, month);
  const save = () => {
    const raw = text.replace(/[,\s]/g, '');
    if (!raw) return setErr('Nhập định mức.');
    const e = onSave(Number(raw), note, fill && later.length > 0);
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
          <h3 className="text-[13px] font-bold text-[#1e3a5f]">Định mức CP quản lý — tháng {fmtMonth(month)}</h3>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </header>
        <div className="p-4 space-y-3">
          <FormRow label="Định mức (VNĐ / MM)" required error={err}>
            <input
              autoFocus
              value={text}
              onChange={(e) => {
                const d = e.target.value.replace(/[^\d]/g, '');
                setText(d ? Number(d).toLocaleString('en-US') : '');
                setErr('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              inputMode="numeric"
              className={`${erp.inputFull} text-right tabular-nums`}
              placeholder="VD: 26,000,000"
            />
          </FormRow>
          <FormRow label="Ghi chú" hint="VD: căn cứ thông báo phân bổ của tập đoàn">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
          </FormRow>
          {later.length > 0 && (
            <label className="flex items-start gap-2 text-[12px] text-slate-700 cursor-pointer pl-[158px]">
              <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} className="mt-0.5" />
              Áp dụng luôn cho {later.length} tháng sau còn trống ({later.map(fmtMonth).join(', ')})
            </label>
          )}
          {ver ? (
            <p className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[3px] px-2 py-1.5 ml-[158px]" data-testid="rate-locked-note">
              Tháng đã chốt v{ver.no} với định mức {vnd(ver.rate)}. Định mức mới chỉ áp dụng khi Kế toán chốt ver mới — số đang đẩy sang CP tài chính / Báo cáo chưa đổi.
            </p>
          ) : (
            cur && <p className="text-[11.5px] text-slate-500 pl-[158px]">Đang là {vnd(cur.value)} — sửa sẽ tính lại CP phân bổ tạm tính của mọi dự án trong tháng.</p>
          )}
        </div>
        <footer className="flex justify-end gap-1.5 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Check} onClick={save}>
            Lưu định mức
          </Btn>
        </footer>
      </motion.div>
    </motion.div>
  );
};
