/**
 * Recruitment › Dashboard team TA — Performance & Pipeline (theo "Report Template (1)" bản cập nhật + "Lưu ý cho đội phần mềm").
 * Giao diện theo base design màn Báo cáo hiệu quả dự án: ErpPage + ErpTitleBar + FilterBar + KpiBox + FolderTabs + Panel + bảng kẻ ô erp.
 * Tab 1 Tổng quan: 6 chỉ số + 6 biểu đồ. Tab 2 Bảng chi tiết: 10 bảng. Mọi ô số: rê chuột xem tử / mẫu, bấm mở danh sách UV / request.
 * Mỗi khối gắn nhãn mốc thời gian (lưu ý #2) + Logic / Thời gian tính / Giải thích (ⓘ, hoặc chân khối khi bật "Hiện Logic · Thời gian tính · Giải thích").
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart3, Camera, Clock3, FileInput, FileSpreadsheet, Filter, Info, LayoutDashboard, ListChecks, PencilLine, ShieldCheck, Table2, X,
} from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, Panel, Segmented, Tone, erp } from '../erp/Erp';
import { drillCls } from '../LedgerDetailModal';
import { TablePager, usePaging } from '../erp/Paging';
import { BLOCKS, dmy, todayIso } from '../../recruitment/rc/rcData';
import { PERIOD_TYPES, PeriodType, weeksInMonth } from '../../recruitment/rc/rcReport';
import {
  DashResult, FUNNEL, FUNNEL_STAGES, FunnelStep, JobShare, LEVELS, RpData, SKILLS, SOURCES, PROCESSED_STAGES, STAGE_STEPS, TA_HUNT_SOURCES, TA_LIST, TIME_BASIS_LABEL, TaCand, TaFilter, TaJob,
  TimeBasis, byTa, byTaInput, computeDash, defaultTaFilter, generateTaData, isKpiTa, isSeniorPlus, OTHER_TA, isTaHunt, ratio, addDays,
} from '../../recruitment/rc/taDash';
import { C, Funnel, HBarChart, MonthBars, RpChart } from './taDashCharts';

// ==========================================================================
// Định dạng
// ==========================================================================
const int = (n: number) => (n ? n.toLocaleString('en-US') : '-');
const one = (n: number | null) => (n == null ? '-' : n ? n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '-');
const pct1 = (v: number | null) => (v == null ? '' : `${(v * 100).toFixed(1)}%`);
const pct0 = (v: number | null) => (v == null ? '' : `${Math.round(v * 100)}%`);
const lbl = (n: number, d: number, digits = 0) => (n ? `${digits ? n.toFixed(digits) : n} | ${pct0(ratio(n, d))}` : '');
const T = (m: string) => `T${+m.slice(5, 7)}`;
const MY = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/** Thanh dữ liệu trong ô (cột Tổng kỳ). */
const dataBar = (v: number, max: number): React.CSSProperties =>
  v > 0 && max > 0 ? { background: `linear-gradient(to right, #dbe8f8 ${(v / max) * 100}%, transparent ${(v / max) * 100}%)` } : {};
/** Màu % theo ngưỡng (luôn kèm chữ số — không dùng màu đơn lẻ). */
const pctTone = (v: number | null, good: number, warn: number) =>
  v == null ? '' : v >= good ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : v >= warn ? 'text-amber-800 bg-amber-50 border-amber-200' : 'text-rose-700 bg-rose-50 border-rose-200';

type Role = 'TAM' | 'TA' | 'BOD';
const PERMS = [
  { key: 'Recruitment.TaDashboard.View', label: 'Xem Dashboard team TA', roles: ['TAM', 'BOD', 'TA'] as Role[] },
  { key: 'Recruitment.TaDashboard.Export', label: 'Xuất Excel từng bảng chi tiết', roles: ['TAM', 'BOD', 'TA'] as Role[] },
  { key: 'Recruitment.TaDashboard.EditRp', label: 'Nhập điểm RP & chỉ tiêu RP (bảng 1)', roles: ['TAM'] as Role[] },
];
const can = (role: Role, key: string) => PERMS.find((p) => p.key === key)!.roles.includes(role);

// ==========================================================================
// Mốc thời gian (lưu ý #2) — nhãn trên mỗi khối
// ==========================================================================
type TimeKind = 'hired' | 'snapshot' | 'input' | 'tam' | 'prob';
const TIME_TAG: Record<TimeKind, { icon: React.ElementType; cls: string; text: (b: TimeBasis) => string; short: (b: TimeBasis) => string }> = {
  hired: { icon: Clock3, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', text: (b) => (b === 1 ? 'TG tính 1 · Ngày gửi onboard sang HCNS' : 'TG tính 2 · Ngày onboard thực tế'), short: (b) => (b === 1 ? 'TG tính 1 · Gửi onboard' : 'TG tính 2 · Onboard') },
  snapshot: { icon: Camera, cls: 'bg-amber-50 text-amber-800 border-amber-200', text: () => 'Hiện tại · không theo kỳ', short: () => 'Hiện tại · không theo kỳ' },
  input: { icon: FileInput, cls: 'bg-teal-50 text-teal-700 border-teal-200', text: () => 'Ngày nhập UV · trong kỳ', short: () => 'Ngày nhập UV · trong kỳ' },
  prob: { icon: ShieldCheck, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: () => 'Ngày có kết quả TV · trong kỳ', short: () => 'Ngày có KQ TV · trong kỳ' },
  tam: { icon: PencilLine, cls: 'bg-slate-100 text-slate-600 border-slate-300', text: () => 'TAM nhập · không theo bộ lọc', short: () => 'TAM nhập' },
};
const TimeTag: React.FC<{ kind: TimeKind; basis: TimeBasis; short?: boolean }> = ({ kind, basis, short }) => {
  const c = TIME_TAG[kind];
  return (
    <span title={`Mốc thời gian: ${c.text(basis)}`} className={`inline-flex items-center gap-1 px-1.5 py-px rounded-[3px] border text-[11px] font-semibold whitespace-nowrap normal-case tracking-normal ${c.cls}`}>
      <c.icon size={11} className="shrink-0" /> {short ? c.short(basis) : c.text(basis)}
    </span>
  );
};
/** ⓘ — rê chuột hiện Logic + Thời gian tính + Giải thích (3 dòng như file mẫu). */
const InfoTip: React.FC<{ logic: React.ReactNode; time: React.ReactNode; explain?: React.ReactNode; align?: 'left' | 'right' }> = ({ logic, time, explain, align = 'right' }) => (
  <span className="relative group inline-flex">
    <Info size={14} className="text-slate-400 group-hover:text-[#1f5fa8] cursor-help" />
    <span className={`invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-opacity absolute z-30 top-5 ${align === 'right' ? 'right-0' : 'left-0'} w-[380px] bg-white border border-slate-300 rounded-[4px] shadow-lg p-3 text-[11.5px] leading-[17px] text-slate-700 font-normal normal-case tracking-normal text-left whitespace-normal`}>
      <b className="text-[#1e3a5f]">Logic</b><br />{logic}
      <span className="block border-t border-slate-100 mt-2 pt-2"><b className="text-[#1e3a5f]">Thời gian tính</b><br />{time}</span>
      {explain && <span className="block border-t border-slate-100 mt-2 pt-2"><b className="text-[#b45309]">Giải thích</b><br />{explain}</span>}
    </span>
  </span>
);
const Notes: React.FC<{ logic: React.ReactNode; time: React.ReactNode; explain?: React.ReactNode; stack?: boolean }> = ({ logic, time, explain, stack }) => (
  <span className={`grid ${stack ? 'grid-cols-1 [&>span]:mb-1.5' : 'grid-cols-[92px_1fr] gap-x-2 gap-y-0.5'} leading-[16px]`}>
    <b className="text-[#1e3a5f]">Logic</b><span>{logic}</span>
    <b className="text-[#1e3a5f]">Thời gian tính</b><span>{time}</span>
    {explain && <><b className="text-[#b45309]">Giải thích</b><span>{explain}</span></>}
  </span>
);

/** Tooltip nổi khi rê chuột vào ô số (lưu ý #1) — position: fixed nên không bị khung cuộn của bảng cắt. */
type HoverTip = { text: string; r: DOMRect } | null;
const TipCtx = createContext<(t: HoverTip) => void>(() => undefined);
const FloatTip: React.FC<{ tip: HoverTip }> = ({ tip }) => {
  if (!tip) return null;
  const below = tip.r.bottom + 120 < window.innerHeight;
  const left = Math.min(Math.max(tip.r.left + tip.r.width / 2, 170), window.innerWidth - 170);
  return (
    <div className="fixed z-[900] pointer-events-none -translate-x-1/2 max-w-[320px] bg-[#1e3a5f] text-white text-[11.5px] leading-[16px] px-2.5 py-1.5 rounded-[4px] shadow-lg whitespace-pre-line"
      style={below ? { top: tip.r.bottom + 6, left } : { top: tip.r.top - 6, left, transform: 'translate(-50%, -100%)' }}>
      {tip.text}
    </div>
  );
};

/** Panel kiểu báo cáo: tiêu đề + nhãn mốc thời gian + ⓘ; Logic / Thời gian tính ở footer khi bật. */
/** Xuất bảng đang hiển thị (theo bộ lọc đang áp) ra Excel; bỏ các dòng ghi chú Logic / Thời gian tính / Giải thích. */
const exportEl = (table: HTMLTableElement | null | undefined, sheet: string, name: string, meta: string[][]) => {
  if (!table) return;
  const clone = table.cloneNode(true) as HTMLTableElement;
  clone.querySelectorAll('tr[data-note]').forEach((r) => r.remove());
  const ws = XLSX.utils.aoa_to_sheet(meta);
  XLSX.utils.sheet_add_dom(ws, clone, { raw: true, origin: { r: meta.length + 1, c: 0 } });
  // Ô chỉ có số / % ⇒ ghi kiểu số để cộng được trong Excel
  Object.keys(ws).forEach((k) => {
    const c = ws[k];
    if (k[0] === '!' || c.t !== 's' || +k.replace(/\D/g, '') <= meta.length + 1) return;
    const v = String(c.v).trim();
    if (/^-?[\d,]+(\.\d+)?$/.test(v)) ws[k] = { t: 'n', v: +v.replace(/,/g, ''), z: v.includes('.') ? '#,##0.0' : '#,##0' };
    else if (/^-?\d+(\.\d+)?%$/.test(v)) ws[k] = { t: 'n', v: +(parseFloat(v) / 100).toFixed(6), z: v.includes('.') ? '0.0%' : '0%' };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, `Dashboard-team-TA_${name.replace(/[\\/:*?"<>|—·]/g, ' ').trim().replace(/\s+/g, '-')}_${todayIso()}.xlsx`);
};
/** Xuất từ dữ liệu (không đọc bảng trên màn) ⇒ popup đang phân trang vẫn xuất đủ mọi dòng. */
const exportAoa = (head: string[], body: (string | number)[][], sheet: string, name: string) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), sheet);
  XLSX.writeFile(wb, `Dashboard-team-TA_${name.replace(/[\\/:*?"<>|—·]/g, ' ').trim().replace(/\s+/g, '-')}_${todayIso()}.xlsx`);
};
const exportTable = (id: string, meta: string[][]) => exportEl(document.getElementById(id)?.querySelector('table'), `Bang ${id.slice(1)}`, `Bang-${id.slice(1)}`, meta);
const ExportBtn: React.FC<{ id: string; meta: string[][] }> = ({ id, meta }) => (
  <button type="button" onClick={() => exportTable(id, meta)} title="Xuất bảng này ra Excel (theo bộ lọc đang áp)"
    className="inline-flex items-center gap-1 h-6 px-2 rounded-[3px] border border-emerald-300 bg-white text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer normal-case">
    <FileSpreadsheet size={12} /> Xuất Excel
  </button>
);

const Box: React.FC<{
  id?: string;
  title: React.ReactNode;
  icon?: React.ElementType;
  time: TimeKind;
  basis: TimeBasis;
  logic: React.ReactNode;
  timeText: React.ReactNode;
  explain?: React.ReactNode;
  showNotes: boolean;
  actions?: React.ReactNode;
  /** Có quyền Recruitment.TaDashboard.Export ⇒ hiện nút Xuất Excel trên bảng có id (D-25). */
  canExport?: boolean;
  /** Các dòng đầu file Excel: kỳ, thời gian tính, bộ lọc. */
  exportMeta?: string[][];
  noPad?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ id, title, icon, time, basis, logic, timeText, explain, showNotes, actions, canExport, exportMeta, noPad, className = '', children }) => (
  <div id={id} className={`scroll-mt-3 min-w-0 ${className}`}>
    <Panel
      title={title}
      icon={icon}
      noPad={noPad}
      className="h-full"
      actions={<>{actions}{id && canExport && <ExportBtn id={id} meta={[[typeof title === 'string' ? title : ''], ...(exportMeta || [])]} />}<TimeTag kind={time} basis={basis} /><InfoTip logic={logic} time={timeText} explain={explain} /></>}
      footer={showNotes ? <Notes logic={logic} time={timeText} explain={explain} /> : undefined}
    >
      {children}
    </Panel>
  </div>
);

// ==========================================================================
// Danh sách khi bấm vào số
// ==========================================================================
interface Drill {
  title: string;
  desc?: string;
  cands?: TaCand[];
  jobs?: JobShare[];
}
const PROB_LABEL: Record<string, string> = { '': '', Probation: 'Đang thử việc', OfficialEmployee: 'Official Employee', LeftInProbation: 'Left in Probation' };
const PROB_CLS: Record<string, string> = { '': '', Probation: 'bg-sky-50 text-sky-700 border-sky-200', OfficialEmployee: 'bg-emerald-50 text-emerald-700 border-emerald-200', LeftInProbation: 'bg-rose-50 text-rose-700 border-rose-200' };
const PROG_CLS: Record<string, string> = { Overdue: 'bg-rose-50 text-rose-700 border-rose-200', 'Near Deadline': 'bg-amber-50 text-amber-800 border-amber-200' };
const Pill: React.FC<{ cls: string; children: React.ReactNode }> = ({ cls, children }) => (
  <span className={`inline-flex items-center px-1.5 py-px rounded-[3px] border text-[11px] font-semibold whitespace-nowrap ${cls}`}>{children}</span>
);

const DrillModal: React.FC<{ drill: Drill; jobOf: (id: string) => TaJob | undefined; canExport: boolean; onClose: () => void }> = ({ drill, jobOf, canExport, onClose }) => {
  const rows = drill.cands || [];
  const jobs = drill.jobs || [];
  // Phân trang 10 / 20 / 50 / 100 (quy tắc chung prototype); STT liên tục qua các trang
  const pgC = usePaging<TaCand>(rows);
  const pgJ = usePaging<JobShare>(jobs);
  const CAND_HEAD = ['#', 'Mã UV', 'Họ tên', 'TA Owner', 'TA Input', 'Request', 'Khối', 'Level', 'Skill', 'Senior+', 'Nguồn', 'Vòng hiện tại', 'Ngày nhập', 'Gửi onboard (TG1)', 'Onboard (TG2)', 'Kết quả thử việc', 'Ngày có KQ TV'];
  const JOB_HEAD = ['#', 'Mã request', 'Khối', 'Vị trí', 'Level', 'Skill', 'NB/ST', 'TA PIC', 'Trạng thái', 'Ngày nhận', 'Deadline', 'Tiến độ', 'SL cần', 'SL còn lại'];
  const doExport = () => {
    if (drill.cands)
      exportAoa(CAND_HEAD, rows.map((c, i) => {
        const j = jobOf(c.jobId);
        return [i + 1, c.code, c.fullName, c.ta || 'Chưa có', c.taInput, j?.code || '', j?.block || '', j?.level || '', j?.skill || '', j && isSeniorPlus(j.level, j.skill) ? '✓' : '',
          c.source + (isTaHunt(c.source) ? ' (TA tự tìm kiếm)' : ''), c.stage, dmy(c.inputDate), dmy(c.acceptDate), dmy(c.onboardDate), PROB_LABEL[c.probation], dmy(c.probationDate)];
      }), 'Ung vien', drill.title);
    else
      exportAoa(JOB_HEAD, jobs.map((s, i) => [i + 1, s.job.code, s.job.block, s.job.position, s.job.level, s.job.skill, s.job.staffing ? 'Staffing' : 'Nội bộ', s.job.taPics.join(', '), s.job.status,
        dmy(s.job.dateReceived), s.job.deadline ? dmy(s.job.deadline) : 'Chưa có', s.progress, s.job.headcount, s.remaining]), 'Request', drill.title);
  };
  const th = `${erp.th} sticky top-0 z-[1] text-left`;
  const td = `${erp.td} whitespace-nowrap`;
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-xs" />
      <div className="relative bg-white w-full max-w-[1280px] rounded-3xl overflow-hidden shadow-2xl z-10 flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-800 flex items-center gap-2"><ListChecks size={16} className="text-[#1f5fa8]" /> {drill.title}</h3>
            <p className="text-[12px] text-slate-600 font-semibold mt-0.5">{drill.cands ? `${rows.length} ứng viên` : `${jobs.length} request`}</p>
            {drill.desc && <p className="text-[11px] text-slate-500">{drill.desc}</p>}
          </div>
          <div className="flex items-center gap-2">
            {canExport && (rows.length > 0 || jobs.length > 0) && (
              <button type="button" onClick={doExport} title="Xuất toàn bộ danh sách này ra Excel (mọi trang)"
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[3px] border border-emerald-300 bg-white text-[12px] font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer">
                <FileSpreadsheet size={13} /> Xuất Excel
              </button>
            )}
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"><X size={18} /></button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4 pt-3">
          {drill.cands && (<>
            <table className={erp.table}>
              <thead><tr>{CAND_HEAD.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={17} className={`${erp.td} text-center text-slate-500 py-8`}>Không có ứng viên.</td></tr>}
                {pgC.rows.map((c, k) => {
                  const i = pgC.start + k;
                  const j = jobOf(c.jobId);
                  return (
                    <tr key={c.id} className={erp.tr}>
                      <td className={`${td} text-right text-slate-400`}>{i + 1}</td>
                      <td className={`${td} ${erp.code}`}>{c.code}</td>
                      <td className={`${td} font-medium`}>{c.fullName}</td>
                      <td className={td}>{c.ta || <span className="text-slate-400">Chưa có</span>}</td>
                      <td className={`${td} text-slate-500`}>{c.taInput}</td>
                      <td className={`${td} ${erp.code}`}>{j?.code}</td>
                      <td className={td}>{j?.block}</td>
                      <td className={td}>{j?.level}</td>
                      <td className={td}>{j?.skill}</td>
                      <td className={`${td} text-center`}>{j && isSeniorPlus(j.level, j.skill) ? <span className="text-emerald-700 font-bold">✓</span> : ''}</td>
                      <td className={td}>{c.source}{isTaHunt(c.source) && <span className="ml-1.5"><Pill cls="bg-teal-50 text-teal-700 border-teal-200">TA tự tìm kiếm</Pill></span>}</td>
                      <td className={td}>{c.stage}</td>
                      <td className={td}>{dmy(c.inputDate)}</td>
                      <td className={td}>{dmy(c.acceptDate)}</td>
                      <td className={td}>{dmy(c.onboardDate)}</td>
                      <td className={td}>{c.probation && <Pill cls={PROB_CLS[c.probation]}>{PROB_LABEL[c.probation]}</Pill>}</td>
                      <td className={td}>{dmy(c.probationDate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePager {...pgC} className="border border-t-0 border-slate-200" />
          </>)}
          {drill.jobs && (<>
            <table className={erp.table}>
              <thead><tr>{JOB_HEAD.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>
                {jobs.length === 0 && <tr><td colSpan={14} className={`${erp.td} text-center text-slate-500 py-8`}>Không có request.</td></tr>}
                {pgJ.rows.map((s, k) => (
                  <tr key={s.job.id + k} className={erp.tr}>
                    <td className={`${td} text-right text-slate-400`}>{pgJ.start + k + 1}</td>
                    <td className={`${td} ${erp.code}`}>{s.job.code}</td>
                    <td className={td}>{s.job.block}</td>
                    <td className={td}>{s.job.position}</td>
                    <td className={td}>{s.job.level}</td>
                    <td className={td}>{s.job.skill}</td>
                    <td className={td}>{s.job.staffing ? 'Staffing' : 'Nội bộ'}</td>
                    <td className={td}>{s.job.taPics.join(', ')}</td>
                    <td className={td}>{s.job.status}</td>
                    <td className={td}>{dmy(s.job.dateReceived)}</td>
                    <td className={td}>{s.job.deadline ? dmy(s.job.deadline) : <span className="text-slate-400">Chưa có</span>}</td>
                    <td className={td}><Pill cls={PROG_CLS[s.progress] || 'bg-slate-50 text-slate-600 border-slate-200'}>{s.progress}</Pill></td>
                    <td className={`${td} ${erp.num}`}>{s.job.headcount}</td>
                    <td className={`${td} ${erp.num} font-semibold`}>{s.remaining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePager {...pgJ} className="border border-t-0 border-slate-200" />
          </>)}
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
// Bảng (kẻ ô kiểu kế toán)
// ==========================================================================
const TH = `${erp.th} text-center`;
const TH0 = `${erp.th} text-left min-w-[120px]`;
const TD = `${erp.td} ${erp.num}`;
const TD0 = `${erp.td} font-semibold text-slate-800 whitespace-nowrap`;
const TableWrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="overflow-x-auto"><table className={erp.table}>{children}</table></div>
);
/** Ô số: rê chuột hiện tử / mẫu, bấm mở danh sách (lưu ý #1). */
const NumCell: React.FC<{ v: React.ReactNode; tip: string; onClick?: () => void; className?: string; style?: React.CSSProperties }> = ({ v, tip, onClick, className = '', style }) => {
  const empty = v === '-' || v === '';
  const setTip = useContext(TipCtx);
  return (
    <td className={`${TD} ${empty ? 'text-slate-300' : ''} ${className} hover:outline hover:outline-1 hover:outline-[#1f5fa8] hover:-outline-offset-1`} style={style}
      onMouseEnter={(e) => !empty && setTip({ text: tip + (onClick && !empty ? '\n▸ Bấm để xem danh sách.' : ''), r: e.currentTarget.getBoundingClientRect() })} onMouseLeave={() => setTip(null)}>
      {onClick && !empty ? <button type="button" onClick={onClick} className={`font-[inherit] ${drillCls}`}>{v}</button> : v}
    </td>
  );
};
const PctTag: React.FC<{ v: number | null; good: number; warn: number }> = ({ v, good, warn }) =>
  v == null ? <span className="text-slate-300">-</span> : <span className={`inline-block min-w-[54px] text-center px-1.5 py-px rounded-[3px] border font-semibold ${pctTone(v, good, warn)}`}>{pct1(v)}</span>;

const TIME_BASIS = <>Thời gian tính 1: ngày TA gửi thông tin onboard sang HCNS, lấy lần gửi gần nhất.<br />Thời gian tính 2: ngày UV onboard thực tế.</>;
const TIME_HIRED = <>{TIME_BASIS}<br />Lấy UV có ngày này nằm trong kỳ đang xem.</>;
const TIME_HIRED_YEAR = <>{TIME_BASIS}<br />Cột T1–T12 theo năm đang chọn; cột Tổng kỳ theo kỳ đang xem (có thể khác tổng 12 tháng).</>;
const TIME_SNAPSHOT = 'Thời điểm hiện tại, không phụ thuộc kỳ đang xem.';
const TIME_INPUT = 'Ngày nhập UV lên IMIS, nằm trong kỳ đang xem.';
const TIME_PROB = 'Ngày UV có kết quả thử việc (ký chính thức hoặc nghỉ trong thử việc), nằm trong kỳ đang xem. Không phụ thuộc Thời gian tính.';
const TIME_PROB_YEAR = 'Ngày UV có kết quả thử việc (ký chính thức hoặc nghỉ trong thử việc). Cột T1–T12 theo năm đang chọn; cột Tổng kỳ theo kỳ đang xem. Không phụ thuộc Thời gian tính.';

/** Ghi chú theo từng cột (file mẫu: dòng Logic / Thời gian tính / Giải thích nằm dưới từng cột của bảng 2, 7, 8, 9). */
interface ColNote { logic?: string; time?: string; explain?: string }
const NoteRows: React.FC<{ lead: number; cols: ColNote[]; tail?: number }> = ({ lead, cols, tail = 0 }) => (
  <>
    {([['logic', 'Logic', 'text-slate-700'], ['time', 'Thời gian tính', 'text-slate-600'], ['explain', 'Giải thích', 'text-[#9a3412]']] as const).map(([k, label, cls]) =>
      cols.some((c) => c[k]) ? (
        <tr key={k} data-note className="bg-[#fbfcfe]">
          <td colSpan={lead} className={`${erp.td} align-top text-[11px] font-bold ${k === 'explain' ? 'text-[#b45309]' : 'text-[#1e3a5f]'}`}>{label}</td>
          {cols.map((c, i) => <td key={i} className={`${erp.td} align-top text-[10.5px] leading-[14px] !whitespace-normal min-w-[110px] max-w-[220px] ${cls}`}>{c[k]}</td>)}
          {tail > 0 && <td colSpan={tail} className={erp.td} />}
        </tr>
      ) : null,
    )}
  </>
);

// ==========================================================================
// Ô chỉ số (cùng kiểu KpiBox của Báo cáo hiệu quả dự án, thêm dòng phụ + nhãn mốc thời gian)
// ==========================================================================
type KpiTone = Tone | 'warn';
const TONE_BAR: Record<KpiTone, string> = { warn: 'border-t-amber-500', good: 'border-t-emerald-600', bad: 'border-t-rose-600', neutral: 'border-t-[#1f5fa8]' };
const TONE_TEXT: Record<KpiTone, string> = { warn: 'text-amber-800 bg-amber-50 border-amber-200', good: 'text-emerald-700 bg-emerald-50 border-emerald-200', bad: 'text-rose-700 bg-rose-50 border-rose-200', neutral: 'text-slate-600 bg-slate-50 border-slate-200' };
const TaKpi: React.FC<{
  label: string;
  value: string;
  tone?: KpiTone;
  badge?: string;
  badgeTip?: string;
  tip: string;
  onClick?: () => void;
  stats: [React.ReactNode, React.ReactNode][];
  logic: React.ReactNode;
  time: React.ReactNode;
  explain: React.ReactNode;
  showNotes: boolean;
  timeKind: TimeKind;
  basis: TimeBasis;
  align?: 'left' | 'right';
}> = ({ label, value, tone = 'neutral', badge, badgeTip, tip, onClick, stats, logic, time, explain, showNotes, timeKind, basis, align = 'left' }) => (
  <div className={`flex flex-col bg-white border border-slate-300 border-t-[3px] ${TONE_BAR[tone]} rounded-[4px] min-w-0`}>
    <div className="flex items-start justify-between gap-2 px-3 pt-2 h-[38px]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 leading-[14px] line-clamp-2" title={label}>{label}</p>
      <span className="flex items-center gap-1.5 shrink-0">
        {badge && <span title={badgeTip} className={`px-1.5 py-px rounded-[3px] border text-[11px] font-bold tabular-nums ${TONE_TEXT[tone]}`}>{badge}</span>}
        <InfoTip logic={logic} time={time} explain={explain} align={align} />
      </span>
    </div>
    <p className="px-3 h-[34px] flex items-center text-[20px] font-bold text-slate-900 tabular-nums whitespace-nowrap" title={tip + (onClick ? '\nBấm để xem danh sách.' : '')}>
      {onClick ? <button type="button" onClick={onClick} className={`font-[inherit] text-left ${drillCls}`}>{value}</button> : value}
    </p>
    <div className="px-3 pb-2 space-y-0.5">
      {stats.map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-2 text-[11.5px] leading-[16px]"><span className="text-slate-500 min-w-0 truncate">{k}</span><span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">{v}</span></div>
      ))}
    </div>
    {showNotes && <div className="px-3 py-2 border-t border-slate-100 text-[11px] text-slate-600"><Notes logic={logic} time={time} explain={explain} stack /></div>}
    <div className="mt-auto px-3 py-1 border-t border-slate-100 bg-slate-50/70 flex items-center"><TimeTag kind={timeKind} basis={basis} short /></div>
  </div>
);
const Link: React.FC<{ children: React.ReactNode; onClick: () => void; tip?: string }> = ({ children, onClick, tip }) => (
  <button type="button" className={`font-[inherit] ${drillCls}`} onClick={onClick} title={tip}>{children}</button>
);

// ==========================================================================
// Nhập điểm RP (TAM)
// ==========================================================================
const RpModal: React.FC<{ rp: RpData; year: number; onClose: () => void; onSave: (rp: RpData) => void }> = ({ rp, year, onClose, onSave }) => {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const [draft, setDraft] = useState<RpData>(() => JSON.parse(JSON.stringify(rp)));
  const setPoint = (ta: string, m: string, v: string) =>
    setDraft((d) => {
      const n = { ...d, points: { ...d.points, [ta]: { ...d.points[ta] } } };
      if (v === '' || isNaN(+v)) delete n.points[ta][m];
      else n.points[ta][m] = Math.max(0, +v);
      return n;
    });
  /** Tổng điểm cả năm — chỉ xem, tự cộng theo số đang gõ. */
  const sumOf = (ta: string) => months.reduce((a, m) => a + (draft.points[ta]?.[m] || 0), 0);
  const setKpi = (ta: string, on: boolean) => setDraft((d) => ({ ...d, kpi: { ...d.kpi, [ta]: on } }));
  const setTarget = (ta: string, v: string) =>
    setDraft((d) => ({ ...d, target: { ...d.target, [ta]: { ...d.target[ta], [String(year)]: v === '' || isNaN(+v) ? 0 : Math.max(0, +v) } } }));
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-xs" />
      <div className="relative bg-white w-full max-w-[1360px] rounded-3xl overflow-hidden shadow-2xl z-10 flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-black text-slate-800 flex items-center gap-2"><PencilLine size={16} className="text-[#1f5fa8]" /> Nhập điểm RP & chỉ tiêu RP — năm {year}</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">TAM nhập chỉ tiêu năm và điểm từng tháng; Tổng điểm và % đạt năm tự tính. Bảng 1 và biểu đồ Điểm RP không đổi khi lọc Skill / Level / Khối / Nguồn… Bỏ chọn "Tính KPI" với TA không tính KPI: không nhập chỉ tiêu, % đạt hiện "-".</p>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <TableWrap>
            <thead><tr>
              <th className={TH0}>TA</th><th className={TH}>Tính KPI</th><th className={TH} title="Mức điểm cần đạt cả năm, TAM nhập. Không phải tổng các tháng.">Chỉ tiêu RP năm</th>
              {months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}
              <th className={TH} title="Tự cộng T1 đến T12">Tổng điểm</th><th className={TH} title="Tổng điểm / Chỉ tiêu RP năm">% đạt năm</th>
            </tr></thead>
            <tbody>
              {TA_LIST.map((ta) => (
                <tr key={ta} className={erp.tr}>
                  <td className={TD0}>{ta}</td>
                  <td className={`${erp.td} text-center`}>
                    <input type="checkbox" className="accent-[#1f5fa8] cursor-pointer" checked={isKpiTa(draft, ta)} onChange={(e) => setKpi(ta, e.target.checked)} />
                  </td>
                  <td className={`${erp.td} !p-1`}>
                    {isKpiTa(draft, ta)
                      ? <input className={`${erp.input} !h-7 w-[90px] text-right`} value={draft.target[ta]?.[String(year)] || ''} onChange={(e) => setTarget(ta, e.target.value)} />
                      : <span className="px-2 text-slate-400 text-[11px]">Không tính KPI</span>}
                  </td>
                  {months.map((m) => (
                    <td key={m} className={`${erp.td} !p-1`}>
                      <input className={`${erp.input} !h-7 w-[58px] text-right`} value={draft.points[ta]?.[m] ?? ''} onChange={(e) => setPoint(ta, m, e.target.value)} />
                    </td>
                  ))}
                  <td className={`${TD} font-bold bg-slate-50`} data-testid={`rp-sum-${ta}`}>{int(sumOf(ta))}</td>
                  <td className={`${TD} bg-slate-50`} data-testid={`rp-pct-${ta}`}><PctTag v={isKpiTa(draft, ta) ? ratio(sumOf(ta), draft.target[ta]?.[String(year)] || 0) : null} good={1} warn={0.85} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-200 flex justify-end gap-2">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={() => onSave(draft)}>Lưu</Btn>
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
// Dải lọc (cùng kiểu FilterBar của Báo cáo hiệu quả dự án)
// ==========================================================================
const FilterBar: React.FC<{ label: string; icon?: React.ElementType; children: React.ReactNode; right?: React.ReactNode }> = ({ label, icon: Icon = Filter, children, right }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 bg-[#f3f6fa] border border-slate-200 rounded-[4px] [&_input]:h-7 [&_select]:h-7 [&_input]:text-[12px] [&_select]:text-[12px]">
    <span className="flex items-center gap-1.5 text-[12px] font-bold text-[#1e3a5f] pr-3 border-r border-slate-300 whitespace-nowrap w-[92px]">
      <Icon size={13} className="text-[#1f5fa8]" /> {label}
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
const Sel: React.FC<{ value: string; onChange: (v: string) => void; options: string[]; width?: string }> = ({ value, onChange, options, width = 'w-28' }) => (
  <select className={`${erp.input} ${width} ${value ? '!border-[#1f5fa8] bg-[#eaf2fc] font-semibold' : ''}`} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Tất cả</option>
    {options.map((o) => <option key={o}>{o}</option>)}
  </select>
);

const TABLE_NAV: [string, string][] = [
  ['t1', '1 · KPI RP'], ['t2', '2 · Khối lượng'], ['t3', '3 · SL đã tuyển'], ['t4', '4 · Senior+'], ['t5', '5 · TA tự tìm kiếm'],
  ['t6', '6 · Pass TV'], ['t7', '7 · Vòng UV'], ['t8', '8 · Chuyển đổi'], ['t9', '9 · Time in stage'], ['t10', '10 · Nguồn'],
];
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

// ==========================================================================
// Trang
// ==========================================================================
export const RcTaDashboardPage: React.FC = () => {
  const today = todayIso();
  const data = useMemo(() => generateTaData(today), [today]);
  const [rp, setRp] = useState<RpData>(data.rp);
  const [f, setF] = useState<TaFilter>(() => defaultTaFilter(today));
  const [role, setRole] = useState<Role>('TAM');
  const [tab, setTab] = useState<'overview' | 'tables'>('overview');
  const [showNotes, setShowNotes] = useState(false);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [rpOpen, setRpOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [hoverTip, setHoverTip] = useState<HoverTip>(null);
  const set = <K extends keyof TaFilter>(k: K, v: TaFilter[K]) => setF((x) => ({ ...x, [k]: v }));

  const d: DashResult = useMemo(() => computeDash(data, f, today), [data, f, today]);
  const b = f.basis;
  const tas = f.ta ? [f.ta] : TA_LIST;
  /** Dòng theo TA Owner / TA PIC: thêm dòng Khác khi có UV / job không thuộc TA nào ở danh sách (D-33). */
  const tasUv = !f.ta && (byTa(d.cands, OTHER_TA).length || byTaInput(d.cvInputList, OTHER_TA).length) ? [...tas, OTHER_TA] : tas;
  const tasJob = !f.ta && d.work[OTHER_TA].jobCount ? [...tas, OTHER_TA] : tas;
  const tasAll = tasUv.length > tasJob.length ? tasUv : tasJob;
  const hd = d.hiredDate;
  const inMonth = (list: TaCand[], m: string) => list.filter((c) => hd(c).startsWith(m));
  const senior = (c: TaCand) => {
    const j = d.jobOf(c.jobId);
    return !!j && isSeniorPlus(j.level, j.skill);
  };
  const open = (title: string, cands: TaCand[], desc?: string) => setDrill({ title, cands, desc });
  const openJobs = (title: string, jobs: JobShare[], desc?: string) => setDrill({ title, jobs, desc });
  const periodText = `${dmy(d.period.from)} – ${dmy(d.period.to)}`;
  const basisWord = b === 1 ? 'Offer Accepted + Onboarded (theo ngày gửi thông tin onboard sang HCNS)' : 'Onboarded (theo ngày onboard thực tế)';

  // ---- Bảng 1 — điểm RP (TAM nhập; không phụ thuộc bộ lọc thuộc tính) ----
  const isKpi = (ta: string) => isKpiTa(rp, ta);
  const rpMonth = (ta: string, m: string) => rp.points[ta]?.[m] || 0;
  const periodMonths = useMemo(() => {
    const out: string[] = [];
    for (let m = d.period.from.slice(0, 7); m <= d.period.to.slice(0, 7); ) {
      out.push(m);
      const y = +m.slice(0, 4), mo = +m.slice(5, 7);
      m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
    }
    return out;
  }, [d.period]);
  const rpTotal = (ta: string) => periodMonths.reduce((a, m) => a + rpMonth(ta, m), 0);
  /** Kỳ lẻ (D-22): Tuần, hoặc Tuỳ chọn không bắt đầu ngày 01 / không kết thúc cuối tháng hoặc hôm nay ⇒ ẩn chỉ tiêu và % đạt RP. */
  const rpOdd = f.periodType === 'Tuần' || (f.periodType === 'Tuỳ chọn' && (!d.period.from.endsWith('-01') || !(addDays(d.period.to, 1).endsWith('-01') || d.period.to === today)));
  /** Chỉ tiêu theo kỳ = chỉ tiêu năm × số tháng của kỳ / 12 (D-10) — dùng chung cho bảng 1 và biểu đồ. */
  const rpTarget = (ta: string) => (isKpi(ta) && !rpOdd ? periodMonths.reduce((a, m) => a + (rp.target[ta]?.[m.slice(0, 4)] || 0) / 12, 0) : 0);
  const rpPct = (ta: string) => (isKpi(ta) && !rpOdd ? ratio(rpTotal(ta), rpTarget(ta)) : null);
  const kpiTas = tas.filter(isKpi);
  const teamRpPct = ratio(kpiTas.reduce((a, t) => a + rpTotal(t), 0), kpiTas.reduce((a, t) => a + rpTarget(t), 0));
  /** Bảng 1 luôn đủ mọi TA, không theo ô lọc TA (D-49). */
  const kpiAll = TA_LIST.filter(isKpi);
  const teamRpPctAll = ratio(kpiAll.reduce((a, t) => a + rpTotal(t), 0), kpiAll.reduce((a, t) => a + rpTarget(t), 0));
  const bestRp = [...kpiTas].sort((a, c) => rpTotal(c) - rpTotal(a))[0];
  const bestRpPct = rpOdd ? undefined : [...kpiTas].sort((a, c) => (rpPct(c) || 0) - (rpPct(a) || 0))[0];
  const RP_ODD_NOTE = 'Kỳ không tròn tháng (Tuần, hoặc Tuỳ chọn không bắt đầu ngày 01 / không kết thúc cuối tháng hoặc hôm nay): Điểm RP lấy đủ các tháng có ngày thuộc kỳ, ẩn chỉ tiêu và % đạt RP.';

  // ---- Bảng 3–6 ----
  const hiredOf = (ta: string | null, list = d.hiredList) => (ta ? byTa(list, ta) : list);
  const seniorList = d.hiredList.filter(senior);
  const huntList = seniorList.filter((c) => isTaHunt(c.source));
  const seniorBy = (ta: string) => byTa(seniorList, ta);
  const huntBy = (ta: string) => byTa(huntList, ta);
  const leader = [...tas].sort((a, c) => seniorBy(c).length - seniorBy(a).length)[0];
  const pass = (l: TaCand[]) => l.filter((c) => c.probation === 'OfficialEmployee');
  const probBy = (ta: string | null, list = d.probList) => (ta ? byTa(list, ta) : list);
  const passPct = (l: TaCand[]) => ratio(pass(l).length, l.length);
  const bestPass = [...tas].filter((t) => probBy(t).length).sort((a, c) => (passPct(probBy(c)) || 0) - (passPct(probBy(a)) || 0))[0];

  // ---- Bảng 7–9 ----
  const funnelBy = (ta: string | null, step: FunnelStep) =>
    step === 'CV Input mới' ? (ta ? byTaInput(d.cvInputList, ta) : d.cvInputList) : d.funnelOf(ta ? byTa(d.inputList, ta) : d.inputList, step);
  /** Bảng 7 — Tổng CV đã xử lý (D-43). */
  const processedBy = (ta: string | null) => (ta ? byTa(d.inputList, ta) : d.inputList).filter((c) => PROCESSED_STAGES.includes(c.stage));
  const tth = (ta: string | null) => d.timeToHire(hiredOf(ta));
  const stage = (ta: string | null, s: (typeof STAGE_STEPS)[number]) => d.stageAvg(hiredOf(ta), s);
  /** Time to Start = Time to Fill + (Accept → Onboard); thiếu một phần ⇒ null, hiện '-' (D-41). */
  const tts = (ta: string | null) => {
    const a = tth(ta).value, c = stage(ta, STAGE_STEPS[5]).value;
    return a == null || c == null ? null : a + c;
  };
  const cycle = (ta: string | null) => {
    const parts = STAGE_STEPS.map((s) => stage(ta, s).value);
    return parts.some((p) => p == null) ? null : parts.reduce<number>((a, p) => a + (p || 0), 0);
  };
  const tthTeam = tth(null);

  const activeFilters = ([['Skill', f.skill], ['Level', f.level], ['NB/ST', f.staffing], ['Khối', f.block], ['TA', f.ta], ['Request', f.request], ['Nguồn', f.source]] as [string, string][])
    .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
  const isDefault = JSON.stringify(f) === JSON.stringify(defaultTaFilter(today));

  // ---- Tiện ích dựng ô ----
  const candCell = (list: TaCand[], title: string, tip: string, style?: React.CSSProperties, className = '') => (
    <NumCell key={title} v={int(list.length)} tip={tip} style={style} className={className} onClick={list.length ? () => open(title, list) : undefined} />
  );
  const workFields: { key: 'jobCount' | 'need' | 'remain' | 'remainSenior' | 'overdueJobs' | 'overdueRemain' | 'nearJobs' | 'nearRemain'; label: string; filter: (s: JobShare) => boolean; logic: string; explain: string; isCount?: boolean }[] = [
    { key: 'jobCount', label: 'Số job đang nhận', filter: () => true, isCount: true, logic: 'Số job "Đang tuyển" có TA là TA PIC (job có 2 TA PIC thì tính cho người thứ nhất).', explain: 'Số job TA đang phụ trách.' },
    { key: 'need', label: 'SL cần tuyển', filter: () => true, logic: 'Tổng SL cần tuyển của job "Đang tuyển".', explain: 'Tổng số người cần tuyển của các job TA đang phụ trách.' },
    { key: 'remain', label: 'SL còn lại', filter: () => true, logic: 'Tổng SL còn lại của job "Đang tuyển" (SL cần − UV Offer Accepted + Onboarded).', explain: 'Số người vẫn chưa tuyển được.' },
    { key: 'remainSenior', label: 'SL còn lại Senior+', filter: (s) => s.senior, logic: 'Tổng SL còn lại, chỉ job Senior+ (Level Senior / Lead / Manager / Director / Head / Chief / C-level, hoặc Skill PM / PMO kể cả Junior / Middle).', explain: 'Như cột SL còn lại nhưng chỉ tính job từ chuyên viên cấp cao trở lên.' },
    { key: 'overdueJobs', label: 'Số job Overdue', filter: (s) => s.progress === 'Overdue', isCount: true, logic: 'Số job "Đang tuyển" có trạng thái tiến độ Overdue (hôm nay đã qua Deadline).', explain: 'Số job đã trễ deadline mà chưa tuyển đủ.' },
    { key: 'overdueRemain', label: 'SL còn lại Overdue', filter: (s) => s.progress === 'Overdue', logic: 'Tổng SL còn lại của job Overdue.', explain: 'Số người còn thiếu của các job đã trễ deadline.' },
    { key: 'nearJobs', label: 'Số job Near Deadline', filter: (s) => s.progress === 'Near Deadline', isCount: true, logic: 'Số job "Đang tuyển" có trạng thái tiến độ Near Deadline (chưa quá hạn, đã chạy ≥ 2/3 thời gian Ngày nhận → Deadline).', explain: 'Số job sắp đến hạn (đã dùng ≥ 2/3 thời gian).' },
    { key: 'nearRemain', label: 'SL còn lại Near Deadline', filter: (s) => s.progress === 'Near Deadline', logic: 'Tổng SL còn lại của job Near Deadline.', explain: 'Số người còn thiếu của các job sắp đến hạn.' },
  ];
  const wt = d.workTotal;
  const exportMeta = [['Kỳ đang xem', periodText], ['Thời gian tính', TIME_BASIS_LABEL[b]], ['Bộ lọc', activeFilters || 'Không']];
  const bx = { exportMeta, basis: b, showNotes, canExport: can(role, 'Recruitment.TaDashboard.Export') };
  const overduePct = ratio(wt.overdueRemain, wt.remain);
  const seniorPct = ratio(seniorList.length, d.hiredList.length);
  const teamPass = passPct(d.probList);

  return (
    <TipCtx.Provider value={setHoverTip}>
    <ErpPage>
      <ErpTitleBar
        crumbs={['Recruitment', 'Dashboard team TA']}
        title="Dashboard quản lý team TA – Performance & Pipeline"
        actions={
          <>
            <span className="text-[12px] text-slate-600">Vai trò demo:</span>
            <Segmented options={(['TAM', 'TA', 'BOD'] as Role[]).map((r) => ({ key: r, label: r }))} value={role} onChange={setRole} />
            <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] border border-slate-300 bg-white text-[12px] font-semibold text-slate-700 cursor-pointer select-none">
              <input type="checkbox" className="accent-[#1f5fa8]" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} /> Hiện Logic · Thời gian tính · Giải thích
            </label>
            {can(role, 'Recruitment.TaDashboard.EditRp') && <Btn variant="success" icon={PencilLine} onClick={() => setRpOpen(true)}>Nhập điểm RP</Btn>}
          </>
        }
        meta={[
          { label: 'Kỳ đang xem', value: `${periodText} (${d.period.days} ngày)` },
          { label: 'Thời gian tính', value: TIME_BASIS_LABEL[b] },
          { label: 'Trạng thái request', value: f.statuses.length ? f.statuses.join(', ') : 'Tất cả' },
          { label: 'Bộ lọc', value: activeFilters || 'Không' },
        ]}
      />

      {/* ---------------- Dải lọc ---------------- */}
      <div className="space-y-1.5">
        <FilterBar label="Kỳ & lọc" right={!isDefault && <Btn className="h-7" onClick={() => setF(defaultTaFilter(today))}>Mặc định</Btn>}>
          <FilterCell label="Loại kỳ">
            <select className={`${erp.input} w-24`} value={f.periodType} onChange={(e) => set('periodType', e.target.value as PeriodType)}>{PERIOD_TYPES.map((p) => <option key={p}>{p}</option>)}</select>
          </FilterCell>
          <FilterCell label="Năm">
            <select className={`${erp.input} w-20`} value={f.year} onChange={(e) => set('year', +e.target.value)}>{[2025, 2026, 2027].map((y) => <option key={y}>{y}</option>)}</select>
          </FilterCell>
          {(f.periodType === 'Tháng' || f.periodType === 'Tuần') && (
            <FilterCell label="Tháng"><select className={`${erp.input} w-16`} value={f.month} onChange={(e) => set('month', +e.target.value)}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></FilterCell>
          )}
          {f.periodType === 'Quý' && <FilterCell label="Quý"><select className={`${erp.input} w-16`} value={f.quarter} onChange={(e) => set('quarter', +e.target.value)}>{[1, 2, 3, 4].map((q) => <option key={q}>{q}</option>)}</select></FilterCell>}
          {f.periodType === 'Nửa năm' && <FilterCell label="Nửa năm"><select className={`${erp.input} w-32`} value={f.half} onChange={(e) => set('half', +e.target.value)}><option value={1}>6 tháng đầu</option><option value={2}>6 tháng cuối</option></select></FilterCell>}
          {f.periodType === 'Tuần' && (
            <FilterCell label="Tuần"><select className={`${erp.input} w-16`} value={f.week} onChange={(e) => set('week', +e.target.value)}>{Array.from({ length: weeksInMonth(f.year, f.month) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></FilterCell>
          )}
          {f.periodType === 'Tuỳ chọn' && (
            <>
              <FilterCell label="Từ"><input type="date" className={`${erp.input} w-36`} value={f.from} onChange={(e) => set('from', e.target.value)} /></FilterCell>
              <FilterCell label="Đến"><input type="date" className={`${erp.input} w-36`} value={f.to} onChange={(e) => set('to', e.target.value)} /></FilterCell>
            </>
          )}
          <span className="h-5 border-l border-slate-300" />
          <FilterCell label="Skill"><Sel value={f.skill} onChange={(v) => set('skill', v)} options={SKILLS} width="w-24" /></FilterCell>
          <FilterCell label="Level"><Sel value={f.level} onChange={(v) => set('level', v)} options={LEVELS} width="w-24" /></FilterCell>
          <FilterCell label="NB/ST"><Sel value={f.staffing} onChange={(v) => set('staffing', v as TaFilter['staffing'])} options={['Nội bộ', 'Staffing']} width="w-24" /></FilterCell>
          <FilterCell label="Khối"><Sel value={f.block} onChange={(v) => set('block', v)} options={BLOCKS.map((x) => x.name)} width="w-32" /></FilterCell>
          <FilterCell label="TA"><Sel value={f.ta} onChange={(v) => set('ta', v)} options={TA_LIST} width="w-24" /></FilterCell>
          <FilterCell label="Request"><input className={`${erp.input} w-32`} placeholder="Mã request" value={f.request} onChange={(e) => set('request', e.target.value)} /></FilterCell>
          <FilterCell label="Nguồn"><Sel value={f.source} onChange={(v) => set('source', v)} options={SOURCES.map((s) => s.name)} width="w-44" /></FilterCell>
          <FilterCell label="Thời gian tính">
            <select className={`${erp.input} w-[350px] ${b === 2 ? '!border-[#1f5fa8] bg-[#eaf2fc] font-semibold' : ''}`} value={b} onChange={(e) => set('basis', +e.target.value as TimeBasis)}
              title="Mốc ngày để đếm SL đã tuyển, Senior+, Time to Fill, nguồn tuyển (bảng 3, 4, 5, 9, 10). Không áp cho Điểm RP, bảng 2 (thời điểm hiện tại), bảng 6 (ngày có kết quả thử việc) và bảng 7, 8 (ngày nhập UV; riêng cột Time to Fill ở bảng 7 có áp).">
              <option value={1}>{TIME_BASIS_LABEL[1]} (mặc định)</option>
              <option value={2}>{TIME_BASIS_LABEL[2]}</option>
            </select>
          </FilterCell>
        </FilterBar>
      </div>

      <FolderTabs
        tabs={[
          { key: 'overview', label: 'Tổng quan (chỉ số & biểu đồ)', icon: LayoutDashboard },
          { key: 'tables', label: 'Bảng chi tiết (1–10)', icon: Table2 },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'overview' ? (
        <>
          {/* ---------------- 6 chỉ số ---------------- */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
            <TaKpi
              label="SL đã tuyển (Hires)" value={int(d.hiredList.length)} timeKind="hired" basis={b} showNotes={showNotes}
              tip={`${d.hiredList.length} UV ${basisWord}, trong kỳ ${periodText}.`} onClick={() => open('SL đã tuyển (Hires) — kỳ đang xem', d.hiredList, `UV ${basisWord}, không gồm Cancelled onboard.`)}
              stats={[
                ['Điểm RP cao nhất', bestRp ? `${bestRp} (${int(rpTotal(bestRp))})` : '-'],
                ['% đạt RP cao nhất', bestRpPct ? `${bestRpPct} (${pct0(rpPct(bestRpPct))})` : '-'],
              ]}
              logic={<>SL đã tuyển = số UV ở trạng thái Offer Accepted hoặc Onboarded, không gồm Cancelled onboard (bảng 3).<br />• Điểm RP: mỗi tháng TAM chấm cho từng TA một số điểm và nhập vào hệ thống. Xem kỳ nào thì cộng điểm các tháng của kỳ đó.{bestRp && rpTotal(bestRp) > 0 && <> Ví dụ {bestRp}: {periodMonths.filter((m) => rpMonth(bestRp, m)).map((m) => `${T(m)} ${int(rpMonth(bestRp, m))}`).join(' + ')} = {int(rpTotal(bestRp))} điểm.</>}<br />• Điểm RP cao nhất: TA có tổng điểm cao nhất, không xét TA không tính KPI.<br />• % đạt RP = tổng điểm / chỉ tiêu.{bestRpPct && rpTarget(bestRpPct) > 0 && <> Ví dụ {bestRpPct}: {int(rpTotal(bestRpPct))} / {int(Math.round(rpTarget(bestRpPct)))} = {pct0(rpPct(bestRpPct))}.</>} Xem cả năm thì lấy chỉ tiêu năm, xem 1 tháng thì lấy 1/12 chỉ tiêu năm. Kỳ không tròn tháng thì không hiện %.<br />Khác cột Onboard ở bảng 7–9: cột đó chỉ đếm UV Onboarded.</>}
              time={<>{TIME_HIRED}<br />Riêng điểm RP: theo tháng TAM nhập, không đổi theo Thời gian tính.</>}
              explain="Số người đã tuyển được: UV đã đồng ý nhận việc hoặc đã đi làm."
            />
            <TaKpi
              label="Senior+ tuyển được" value={int(seniorList.length)} timeKind="hired" basis={b} showNotes={showNotes}
              tip={`Senior+ ${seniorList.length} / SL đã tuyển ${d.hiredList.length} (${pct1(seniorPct)}).`} onClick={() => open('Senior+ tuyển được — kỳ đang xem', seniorList)}
              badge={seniorPct == null ? undefined : pct0(seniorPct)} badgeTip="Senior+ / SL đã tuyển"
              stats={[
                ['Từ TA tự tìm kiếm', <Link onClick={() => open('Senior+ từ nguồn TA tự tìm kiếm', huntList)} tip={`${huntList.length} / ${seniorList.length} Senior+`}>{pct0(ratio(huntList.length, seniorList.length)) || '-'} ({huntList.length})</Link>],
                ['Dẫn đầu', leader && seniorBy(leader).length ? `${leader} (${seniorBy(leader).length})` : '-'],
              ]}
              logic={<>Senior+ = trong SL đã tuyển, đếm UV có Level Senior / Lead / Manager / Director / Head / Chief / C-level, hoặc Skill PM / PMO kể cả Junior, Middle (bảng 4).<br />• Ô % = Senior+ / SL đã tuyển. Đang hiện: {seniorList.length} / {d.hiredList.length} = {pct0(seniorPct) || '-'}.<br />• Từ TA tự tìm kiếm = Senior+ có nguồn {TA_HUNT_SOURCES.join(', ')} / tổng Senior+ (bảng 5). Đang hiện: {huntList.length} / {seniorList.length} = {pct0(ratio(huntList.length, seniorList.length)) || '-'}.<br />• Dẫn đầu: TA Owner có nhiều UV Senior+ nhất trong kỳ; số trong ngoặc là số UV Senior+. TA Owner = người gán UV vào request, cột TA Owner ở danh sách ứng viên.</>}
              time={TIME_HIRED}
              explain="Số người tuyển được cho vị trí cấp cao: từ Senior trở lên, hoặc PM / PMO."
            />
            <TaKpi
              label="SL còn phải tuyển (Open headcount)" value={one(wt.remain)} timeKind="snapshot" basis={b} showNotes={showNotes}
              tip={`Tổng SL còn lại của ${wt.jobCount} job (hiện tại).`} onClick={() => openJobs('SL còn phải tuyển — job đang tuyển', wt.jobs)}
              stats={[
                ['Đang tuyển', <Link onClick={() => openJobs('Job đang tuyển', wt.jobs)}>{wt.jobCount} job</Link>],
                ['SL đang nhận', one(wt.need)],
                ['SL Near Deadline', <Link onClick={() => openJobs('Job Near Deadline', wt.jobs.filter((s) => s.progress === 'Near Deadline'))}>{one(wt.nearRemain)} ({wt.nearJobs} job)</Link>],
              ]}
              logic={<>SL còn phải tuyển = cộng SL còn lại của các job Đang tuyển (bảng 2). SL còn lại của 1 job = SL cần tuyển − số UV Offer Accepted và Onboarded của job đó.<br />• Đang tuyển: số job ở trạng thái Đang tuyển, không gồm Chờ nhận việc.<br />• SL đang nhận: cộng SL cần tuyển của các job đó, gồm cả phần đã tuyển được. Đang hiện: cần {one(wt.need)}, còn lại {one(wt.remain)}.<br />• SL Near Deadline: SL còn lại của job chưa quá hạn nhưng đã dùng từ 2/3 thời gian trở lên, tính từ ngày nhận yêu cầu đến deadline.</>}
              time={TIME_SNAPSHOT}
              explain="Số người chưa tuyển được của các job đang mở."
            />
            <TaKpi
              label="% SL quá hạn (Overdue)" value={pct1(overduePct) || '-'} timeKind="snapshot" basis={b} tone={overduePct ? 'bad' : 'neutral'} showNotes={showNotes}
              tip={`SL quá hạn ${one(wt.overdueRemain)} / SL còn phải tuyển ${one(wt.remain)}.`} onClick={() => openJobs('Job Overdue', wt.jobs.filter((s) => s.progress === 'Overdue'))}
              stats={[['Job Overdue', String(wt.overdueJobs)], ['SL quá hạn', one(wt.overdueRemain)]]}
              logic={<>% SL quá hạn = SL quá hạn / SL còn phải tuyển (bảng 2). Đang hiện: {one(wt.overdueRemain)} / {one(wt.remain)} = {pct1(overduePct) || '-'}.<br />• Job Overdue: số job Đang tuyển mà hôm nay đã qua deadline. Job chưa có deadline không tính là quá hạn.<br />• SL quá hạn: cộng SL còn lại của các job Overdue, không phải số job.</>}
              time={TIME_SNAPSHOT}
              explain="Trong số người còn phải tuyển, bao nhiêu % thuộc job đã trễ deadline."
            />
            <TaKpi
              label="Time to Fill (ngày) · yêu cầu → UV nhận offer" value={one(tthTeam.value)} timeKind="hired" basis={b} align="right" showNotes={showNotes}
              tip={`TB = ${int(tthTeam.sum)} ngày / ${tthTeam.n} UV có đủ 2 mốc (ngày nhận yêu cầu, ngày accept offer).`}
              onClick={() => open('Time to Fill — UV có đủ 2 mốc', d.hiredList.filter((c) => tthTeam.ids.includes(c.id)))}
              stats={[['Time to Start', tts(null) == null ? '-' : `${one(tts(null))} ngày`], ['Cycle Time', cycle(null) == null ? '-' : `${one(cycle(null))} ngày`]]}
              logic={<>Time to Fill = cộng số ngày từ ngày nhận yêu cầu đến ngày UV đồng ý offer / số UV có đủ 2 mốc ngày (bảng 9). Đang hiện: {int(tthTeam.sum)} ngày / {tthTeam.n} UV = {one(tthTeam.value)}.<br />• Time to Start = Time to Fill + số ngày trung bình từ đồng ý offer đến đi làm. Đang hiện: {one(tthTeam.value)} + {one(stage(null, STAGE_STEPS[5]).value)} = {one(tts(null))} (cộng trước khi làm tròn).<br />• Cycle Time = cộng số ngày trung bình của 6 chặng: {STAGE_STEPS.map((x) => `${x.label} ${one(stage(null, x).value)}`).join('; ')}.<br />Lấy UV đã tuyển trong kỳ (như ô SL đã tuyển). Ngày UV đồng ý offer lấy theo ngày TA gửi thông tin onboard sang HCNS.<br />Mỗi chặng chỉ tính UV có đủ 2 mốc ngày của chặng đó. Chặng nào chưa có số (ví dụ chưa ai đi làm) thì Time to Start, Cycle Time hiện "-".</>}
              time={TIME_HIRED}
              explain="Trung bình mất bao nhiêu ngày từ lúc nhận yêu cầu đến khi UV đồng ý offer."
            />
            <TaKpi
              label="Tỷ lệ Pass thử việc" value={pct1(teamPass) || '-'} timeKind="prob" basis={b} align="right" tone={teamPass == null ? 'neutral' : teamPass >= 0.85 ? 'good' : teamPass >= 0.7 ? 'warn' : 'bad'} showNotes={showNotes}
              tip={`Pass TV ${pass(d.probList).length} / Hết TV ${d.probList.length} UV.`} onClick={() => open('Hết thử việc — kỳ đang xem', d.probList)}
              stats={[
                ['Pass TV / Hết TV', <><Link onClick={() => open('Pass thử việc (Official Employee)', pass(d.probList))}>{pass(d.probList).length}</Link> / {d.probList.length} UV</>],
                ['Cao nhất', bestPass ? `${bestPass} (${pct0(passPct(probBy(bestPass)))})` : '-'],
              ]}
              logic={<>% Pass TV = Pass TV / Hết TV (bảng 6). Đang hiện: {pass(d.probList).length} / {d.probList.length} = {pct1(teamPass) || '-'}.<br />• Pass TV: số UV được ký chính thức (Official Employee).<br />• Hết TV: số UV đã có kết quả = ký chính thức + nghỉ trong thử việc (Left in Probation). UV đang thử việc chưa tính.<br />• Cao nhất: TA có % Pass TV cao nhất, chỉ xét TA có UV đã hết thử việc trong kỳ.</>}
              time={TIME_PROB}
              explain="Trong số UV đã kết thúc thử việc, bao nhiêu % được ký chính thức."
            />
          </div>

          {/* ---------------- Biểu đồ (tự tính từ dữ liệu gốc — không lấy từ bảng chi tiết) ---------------- */}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-3">
            <Box title="Điểm RP & % đạt RP theo TA (kỳ)" icon={BarChart3} time="tam" className="xl:col-span-3" {...bx}
              logic={<>Cột = tổng điểm RP TAM nhập cho TA trong các tháng thuộc kỳ đang xem (bảng 1).<br />Vạch đứt = chỉ tiêu RP của kỳ = chỉ tiêu RP năm × số tháng của kỳ / 12.<br />% đạt RP = Điểm RP / chỉ tiêu RP của kỳ, in trên nhãn cột.<br />TA không tính KPI không có chỉ tiêu và % đạt RP.<br />{RP_ODD_NOTE}</>}
              timeText="Do TAM nhập; không thay đổi khi lọc Skill, Level, Nội bộ / Staffing, Khối, Request, Nguồn, Thời gian tính."
              explain="TAM chấm điểm RP cho từng TA theo tháng. Cột càng cao, TA tuyển được càng nhiều vị trí khó; vạch đứt là mức điểm cần đạt trong kỳ.">
              <RpChart
                data={tas.map((t) => ({
                  label: t, value: rpTotal(t), target: isKpi(t) && !rpOdd ? rpTarget(t) : null, pct: rpPct(t),
                  tip: rpOdd
                    ? [{ color: C.s1, label: 'Điểm RP (kỳ)', value: int(rpTotal(t)) }, { label: '% đạt RP', value: 'Ẩn — kỳ không tròn tháng' }]
                    : isKpi(t)
                    ? [{ color: C.s1, label: 'Điểm RP (kỳ)', value: int(rpTotal(t)) }, { label: 'Chỉ tiêu RP (kỳ)', value: int(Math.round(rpTarget(t))) }, { label: '% đạt RP', value: pct1(rpPct(t)) }]
                    : [{ color: C.soft, label: 'Điểm RP (kỳ)', value: int(rpTotal(t)) }, { label: 'KPI', value: 'Không tính' }],
                }))}
              />
            </Box>
            <Box title="Funnel UV của team (kỳ) – SL | % so với vòng trước" icon={BarChart3} time="input" className="xl:col-span-2" {...bx}
              logic="Đếm UV của cả team được nhập lên IMIS trong kỳ, theo trạng thái hiện tại của UV; trạng thái được đếm ở từng vòng xem Logic bảng 7. UV đang đi tiếp (đang chờ phỏng vấn, Offering, Offer Accepted…) chưa được đếm. UV ứng tuyển nhiều job chỉ đếm 1 người, lấy job đi xa nhất. % = SL vòng này / SL vòng liền trước. Độ dài thanh không theo tỷ lệ tuyến tính, đọc số in trên thanh."
              timeText={TIME_INPUT}
              explain="Từ bao nhiêu hồ sơ ban đầu, còn bao nhiêu UV đi tiếp ở mỗi vòng. Vòng có % thấp là điểm nghẽn.">
              <Funnel
                steps={FUNNEL.map((s, i) => ({ label: s, n: funnelBy(null, s).length, conv: i ? ratio(funnelBy(null, s).length, funnelBy(null, FUNNEL[i - 1]).length) : null }))}
                onPick={(i) => open(`Funnel — ${FUNNEL[i]}`, funnelBy(null, FUNNEL[i]))}
              />
            </Box>

            <Box title="SL đã tuyển, Senior+, Senior+ từ TA tự tìm kiếm theo TA (kỳ)" icon={BarChart3} time="hired" className="xl:col-span-3" {...bx}
              logic={<>Tính theo TA Owner của UV (TA Owner = người gán UV vào request, cột TA Owner ở danh sách ứng viên).<br />SL đã tuyển = số UV của TA ở trạng thái Offer Accepted hoặc Onboarded, không gồm Cancelled onboard.<br />Senior+ = UV Level Senior / Lead / Manager / Director / Head / Chief / C-level, hoặc Skill PM / PMO; % = Senior+ / SL đã tuyển.<br />Senior+ TA tự tìm kiếm = Senior+ có nguồn {TA_HUNT_SOURCES.join(', ')}; % = Senior+ TA tự tìm kiếm / Senior+.</>}
              timeText={TIME_HIRED}
              explain="Đo số lượng tuyển được, khả năng tuyển vị trí cấp cao và mức chủ động tìm nguồn của từng TA.">
              <HBarChart
                series={[{ name: 'SL đã tuyển', color: C.s1 }, { name: 'Senior+ (% / SL đã tuyển)', color: C.s2 }, { name: 'Senior+ TA tự tìm kiếm (% / Senior+)', color: C.s3 }]}
                rows={tasUv.map((t) => {
                  const h = hiredOf(t).length, s = seniorBy(t).length, hu = huntBy(t).length;
                  return { label: t, values: [{ v: h, text: int(h) }, { v: s, text: lbl(s, h) }, { v: hu, text: lbl(hu, s) }] };
                })}
                onPick={(ri, si) => {
                  const t = tasUv[ri];
                  open(`${t} — ${['SL đã tuyển', 'Senior+', 'Senior+ TA tự tìm kiếm'][si]}`, si === 0 ? hiredOf(t) : si === 1 ? seniorBy(t) : huntBy(t));
                }}
              />
            </Box>
            <Box title="Hết thử việc & Pass thử việc theo TA (kỳ)" icon={BarChart3} time="prob" className="xl:col-span-2" {...bx}
              logic="Tính theo TA Owner của UV. Hết TV = số UV của TA đã có kết quả thử việc (Official Employee hoặc Left in Probation). Pass TV = số UV Official Employee. % = Pass TV / Hết TV. UV đang thử việc chưa được tính."
              timeText={TIME_PROB}
              explain="Đo chất lượng tuyển: UV tuyển vào có vượt qua thử việc không.">
              <HBarChart
                series={[{ name: 'Hết TV (UV)', color: C.s1 }, { name: 'Pass TV (UV) · % / Hết TV', color: C.s2 }]}
                rows={tasUv.map((t) => {
                  const h = probBy(t).length, p = pass(probBy(t)).length;
                  return { label: t, values: [{ v: h, text: int(h) }, { v: p, text: lbl(p, h) }] };
                })}
                onPick={(ri, si) => open(`${tasUv[ri]} — ${si ? 'Pass TV' : 'Hết TV'}`, si ? pass(probBy(tasUv[ri])) : probBy(tasUv[ri]))}
              />
            </Box>

            <Box title={`SL đã tuyển & Senior+ theo tháng (năm ${f.year})`} icon={BarChart3} time="hired" className="xl:col-span-3" {...bx}
              logic="Mỗi cột = SL đã tuyển của cả team trong tháng (Offer Accepted hoặc Onboarded, không gồm Cancelled onboard). Senior+ = số UV Senior+ trong số đó. % = Senior+ / SL đã tuyển cùng tháng (rê chuột vào tháng để xem)."
              timeText={<>{TIME_BASIS}<br />Theo 12 tháng của năm đang chọn, không phụ thuộc kỳ đang xem.</>}
              explain="Xem xu hướng tuyển theo tháng trong năm: tháng nào cao, tháng nào thấp và tỷ trọng vị trí cấp cao.">
              <MonthBars
                names={['SL đã tuyển', 'Senior+']}
                data={d.months.map((m) => {
                  const h = inMonth(d.hiredYear, m), s = h.filter(senior);
                  return {
                    label: T(m), a: h.length, b: s.length, bText: lbl(s.length, h.length), title: `Tháng ${MY(m)}`,
                    tip: [{ color: C.s1, label: 'SL đã tuyển', value: String(h.length) }, { color: C.s2, label: 'Senior+', value: String(s.length) }, { label: 'Nhãn Senior+ (SL | %)', value: lbl(s.length, h.length) || '-' }],
                  };
                })}
                onPick={(i, s) => {
                  const h = inMonth(d.hiredYear, d.months[i]);
                  open(`${MY(d.months[i])} — ${s ? 'Senior+' : 'SL đã tuyển'}`, s ? h.filter(senior) : h);
                }}
              />
            </Box>
            <Box title="SL còn phải tuyển theo TA – quá hạn / sắp trễ hạn (hiện tại)" icon={BarChart3} time="snapshot" className="xl:col-span-2" {...bx}
              logic="Chỉ tính job đang tuyển. SL còn phải tuyển = SL còn lại của job. SL quá hạn = SL còn lại của job đã qua deadline. SL Near Deadline = SL còn lại của job chưa quá hạn nhưng đã dùng từ 2/3 thời gian trở lên (ngày nhận yêu cầu → deadline). Tính theo TA PIC của Yêu cầu tuyển dụng, không theo TA Owner; job có 2 TA PIC thì tính cho người thứ nhất. % = so với SL còn phải tuyển của TA."
              timeText={TIME_SNAPSHOT}
              explain="Mỗi TA đang phải tuyển bao nhiêu người, bao nhiêu người thuộc job đã trễ hoặc sắp trễ hạn.">
              <HBarChart
                series={[{ name: 'SL còn phải tuyển (tổng)', color: C.s1 }, { name: 'SL quá hạn', color: C.s2 }, { name: 'SL Near Deadline', color: C.s3 }]}
                rows={tasJob.map((t) => {
                  const w = d.work[t];
                  return { label: t, values: [{ v: w.remain, text: one(w.remain) }, { v: w.overdueRemain, text: lbl(w.overdueRemain, w.remain, 1) }, { v: w.nearRemain, text: lbl(w.nearRemain, w.remain, 1) }] };
                })}
                onPick={(ri, si) => {
                  const w = d.work[tasJob[ri]];
                  openJobs(`${tasJob[ri]} — ${['SL còn phải tuyển', 'SL quá hạn', 'SL Near Deadline'][si]}`, si === 0 ? w.jobs : w.jobs.filter((s) => s.progress === (si === 1 ? 'Overdue' : 'Near Deadline')));
                }}
              />
            </Box>
          </div>

          {/* ---------------- Dữ liệu biểu đồ A / B / C ---------------- */}
          <Panel title="Dữ liệu biểu đồ – tự tính từ dữ liệu ứng viên, yêu cầu tuyển dụng, điểm RP và chỉ tiêu KPI TA" icon={Table2} noPad collapsible defaultOpen={false}
            footer="Không lấy từ các bảng ở tab Bảng chi tiết. Rê chuột vào ô để xem tử số / mẫu số, bấm số gạch chân để mở danh sách.">
            <p className="px-3 pt-2 pb-1 text-[12px] font-bold text-[#1e3a5f]">A. Theo TA — biểu đồ Điểm RP, SL đã tuyển / Senior+, Hết TV / Pass TV, SL còn phải tuyển</p>
            <TableWrap>
              <thead><tr>{['TA', 'Điểm RP (kỳ)', 'Chỉ tiêu RP (kỳ)', '% đạt RP', 'SL đã tuyển', 'Senior+', 'Senior+ TA tự tìm kiếm', 'Nhãn Senior+', 'Nhãn TA tự tìm kiếm', 'Hết TV', 'Pass TV', 'Nhãn Pass TV', 'SL còn phải tuyển', 'SL quá hạn', 'SL Near Deadline', 'Nhãn quá hạn', 'Nhãn Near Deadline'].map((h, i) => <th key={h} className={`${i ? TH : TH0} !whitespace-normal leading-tight`}>{h}</th>)}</tr></thead>
              <tbody>
                {[...tasAll, null].map((t) => {
                  const name = t || 'Tổng team';
                  const h = hiredOf(t), s = t ? seniorBy(t) : seniorList, hu = t ? huntBy(t) : huntList, pr = probBy(t), w = t ? d.work[t] : wt;
                  const pts = t ? rpTotal(t) : tas.reduce((a, x) => a + rpTotal(x), 0);
                  const tg = t ? rpTarget(t) : kpiTas.reduce((a, x) => a + rpTarget(x), 0);
                  const pc = t ? rpPct(t) : teamRpPct;
                  return (
                    <tr key={name} className={t ? erp.tr : erp.totalRow}>
                      <td className={TD0}>{name}</td>
                      <NumCell v={int(pts)} tip={`${name}: tổng điểm RP TAM nhập, ${periodMonths.length} tháng của kỳ`} />
                      <NumCell v={rpOdd ? '-' : t && !isKpi(t) ? '' : int(Math.round(tg))} tip={rpOdd ? 'Kỳ không tròn tháng — ẩn chỉ tiêu' : t && !isKpi(t) ? 'Không tính KPI' : `Chỉ tiêu năm × ${periodMonths.length} tháng / 12`} />
                      <NumCell v={pc == null ? '-' : pct0(pc)} tip={rpOdd ? 'Kỳ không tròn tháng — ẩn % đạt RP' : pc == null ? 'Không tính KPI — hiện "-", không hiện 0%' : `${int(t ? pts : kpiTas.reduce((a, x) => a + rpTotal(x), 0))} / ${int(Math.round(tg))}${t ? '' : ' (chỉ TA tính KPI)'}`} />
                      {candCell(h, `${name} — SL đã tuyển`, `${h.length} UV Offer Accepted + Onboarded`)}
                      {candCell(s, `${name} — Senior+`, `${s.length} Senior+`)}
                      {candCell(hu, `${name} — Senior+ TA tự tìm kiếm`, `${hu.length} Senior+ nguồn TA tự tìm kiếm`)}
                      <NumCell v={lbl(s.length, h.length)} tip={`Senior+ ${s.length} / SL đã tuyển ${h.length}`} />
                      <NumCell v={lbl(hu.length, s.length)} tip={`TA tự tìm kiếm ${hu.length} / Senior+ ${s.length}`} />
                      {candCell(pr, `${name} — Hết TV`, `${pr.length} UV đã có kết quả thử việc`)}
                      {candCell(pass(pr), `${name} — Pass TV`, `${pass(pr).length} UV Official Employee`)}
                      <NumCell v={lbl(pass(pr).length, pr.length)} tip={`Pass TV ${pass(pr).length} / Hết TV ${pr.length}`} />
                      <NumCell v={one(w.remain)} tip={`SL còn lại của ${w.jobCount} job`} onClick={w.jobs.length ? () => openJobs(`${name} — SL còn phải tuyển`, w.jobs) : undefined} />
                      <NumCell v={one(w.overdueRemain)} tip={`SL còn lại của ${w.overdueJobs} job Overdue`} />
                      <NumCell v={one(w.nearRemain)} tip={`SL còn lại của ${w.nearJobs} job Near Deadline`} />
                      <NumCell v={lbl(w.overdueRemain, w.remain, 1)} tip={`SL quá hạn ${one(w.overdueRemain)} / SL còn phải tuyển ${one(w.remain)}`} />
                      <NumCell v={lbl(w.nearRemain, w.remain, 1)} tip={`SL Near Deadline ${one(w.nearRemain)} / SL còn phải tuyển ${one(w.remain)}`} />
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
            <p className="px-3 pt-3 pb-1 text-[12px] font-bold text-[#1e3a5f]">B. Theo tháng của năm {f.year} — biểu đồ SL đã tuyển & Senior+ theo tháng</p>
            <TableWrap>
              <thead><tr><th className={TH0}>Tháng</th>{d.months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}</tr></thead>
              <tbody>
                <tr className={erp.tr}><td className={TD0}>SL đã tuyển</td>{d.months.map((m) => candCell(inMonth(d.hiredYear, m), `${MY(m)} — SL đã tuyển`, `${inMonth(d.hiredYear, m).length} UV`))}</tr>
                <tr className={erp.tr}><td className={TD0}>Senior+</td>{d.months.map((m) => candCell(inMonth(d.hiredYear, m).filter(senior), `${MY(m)} — Senior+`, `${inMonth(d.hiredYear, m).filter(senior).length} UV Senior+`))}</tr>
                <tr className={erp.tr}><td className={TD0}>Nhãn Senior+</td>{d.months.map((m) => { const h = inMonth(d.hiredYear, m); const s = h.filter(senior).length; return <NumCell key={m} v={lbl(s, h.length)} tip={`Senior+ ${s} / SL đã tuyển ${h.length}`} />; })}</tr>
              </tbody>
            </TableWrap>
            <p className="px-3 pt-3 pb-1 text-[12px] font-bold text-[#1e3a5f]">C. Funnel UV của team trong kỳ (theo ngày nhập UV) — biểu đồ Funnel</p>
            <TableWrap>
              <thead><tr><th className={TH0}>Vòng</th>{FUNNEL.map((s) => <th key={s} className={TH}>{s}</th>)}</tr></thead>
              <tbody>
                <tr className={erp.tr}><td className={TD0}>Số UV</td>{FUNNEL.map((s) => candCell(funnelBy(null, s), `Funnel — ${s}`, `${funnelBy(null, s).length} UV`))}</tr>
                <tr className={erp.tr}><td className={TD0}>% so với vòng trước</td>{FUNNEL.map((s, i) => { const a = funnelBy(null, s).length, c = i ? funnelBy(null, FUNNEL[i - 1]).length : 0; return <NumCell key={s} v={i ? pct0(ratio(a, c)) : ''} tip={i ? `${s} ${a} / ${FUNNEL[i - 1]} ${c}` : 'Vòng đầu'} />; })}</tr>
                <tr className={erp.tr}><td className={TD0}>Nhãn</td>{FUNNEL.map((s, i) => { const a = funnelBy(null, s).length; return <NumCell key={s} v={i ? lbl(a, funnelBy(null, FUNNEL[i - 1]).length) : int(a)} tip="SL | % so với vòng trước" />; })}</tr>
              </tbody>
            </TableWrap>
          </Panel>
        </>
      ) : (
        <>
          {/* ---------------- Chuyển nhanh giữa các bảng ---------------- */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-slate-600 mr-1">Đến bảng:</span>
            {TABLE_NAV.map(([id, label]) => (
              <button key={id} type="button" onClick={() => go(id)} className="h-7 px-2.5 rounded-[3px] border border-slate-300 bg-white text-[12px] text-slate-700 hover:bg-[#eaf2fc] hover:border-[#1f5fa8] cursor-pointer">{label}</button>
            ))}
            <span className="ml-auto text-[11px] text-slate-500">Rê chuột vào ô để xem tử / mẫu · bấm số gạch chân để mở danh sách</span>
          </div>

          {/* Bảng 1 */}
          <Box id="t1" title={`1 · KPI theo TA [KỲ – cột tháng theo năm, cột Tổng & % đạt theo kỳ] — năm ${f.year}`} icon={Table2} time="tam" noPad {...bx}
            actions={!can(role, 'Recruitment.TaDashboard.EditRp') && <span className="text-[11px] text-slate-400 normal-case" title="Thiếu quyền Recruitment.TaDashboard.EditRp">Chỉ TAM nhập điểm RP</span>}
            logic={`Điểm RP theo tháng do TAM nhập. Tổng kỳ = tổng điểm các tháng thuộc kỳ đang xem. % Đạt RP = Tổng kỳ / chỉ tiêu RP của kỳ; chỉ tiêu của kỳ = chỉ tiêu năm × số tháng của kỳ / 12. TA không tính KPI hiện '-', không hiện 0%. Dòng Tổng team: % chỉ tính các TA có KPI. ${RP_ODD_NOTE}`}
            timeText="Do TAM nhập; không thay đổi khi lọc, kể cả ô TA; chỉ theo kỳ đang xem."
            explain="Điểm RP TAM chốt cho từng TA theo tháng. Đây là nguồn của Điểm RP cao nhất, % đạt RP cao nhất ở ô SL đã tuyển và biểu đồ Điểm RP.">
            {(() => {
              const tMax = Math.max(0, ...TA_LIST.map(rpTotal));
              return (
                <TableWrap>
                  <thead><tr><th className={TH0}>TA</th>{d.months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}<th className={TH}>Tổng kỳ</th><th className={TH}>% Đạt RP</th></tr></thead>
                  <tbody>
                    {TA_LIST.map((t) => (
                      <tr key={t} className={erp.tr}>
                        <td className={TD0}>{t}{!isKpi(t) && <span className="ml-1.5 text-[10.5px] font-normal text-slate-400">không KPI</span>}</td>
                        {d.months.map((m) => <NumCell key={m} v={one(rpMonth(t, m))} tip={`${t} · ${MY(m)}: ${rpMonth(t, m)} điểm RP (TAM nhập)`} />)}
                        <NumCell v={one(rpTotal(t))} tip={`Tổng điểm RP ${periodMonths.length} tháng của kỳ đang xem`} className="font-bold" style={dataBar(rpTotal(t), tMax)} />
                        <NumCell v={<PctTag v={rpPct(t)} good={1} warn={0.85} />} className="text-center"
                          tip={rpOdd ? 'Kỳ không tròn tháng — ẩn % đạt RP' : isKpi(t) ? `${int(rpTotal(t))} / chỉ tiêu kỳ ${int(Math.round(rpTarget(t)))}\n(chỉ tiêu năm ${int(rp.target[t]?.[String(f.year)] || 0)} × ${periodMonths.length}/12)` : 'Không tính KPI — hiện "-"'} />
                      </tr>
                    ))}
                    <tr className={erp.totalRow}>
                      <td className={TD0}>Tổng team</td>
                      {d.months.map((m) => <td key={m} className={TD}>{one(TA_LIST.reduce((a, t) => a + rpMonth(t, m), 0))}</td>)}
                      <td className={TD}>{one(TA_LIST.reduce((a, t) => a + rpTotal(t), 0))}</td>
                      <NumCell v={<PctTag v={teamRpPctAll} good={1} warn={0.85} />} className="text-center" tip="Chỉ cộng TA tính KPI: tổng điểm / tổng chỉ tiêu kỳ" />
                    </tr>
                  </tbody>
                </TableWrap>
              );
            })()}
          </Box>

          {/* Bảng 2 */}
          <Box id="t2" title="2 · Khối lượng công việc – SL đang phụ trách [HIỆN TẠI]" icon={Table2} time="snapshot" noPad {...bx}
            logic={<>Job ở trạng thái Đang tuyển (không gồm Chờ nhận việc), tính cho TA PIC của job theo Yêu cầu tuyển dụng; job có 2 TA PIC thì tính cho người thứ nhất. Overdue / Near Deadline lấy theo trạng thái tiến độ của Yêu cầu tuyển dụng.<br />Logic và giải thích từng cột: rê chuột vào tiêu đề cột, hoặc bật "Hiện Logic · Thời gian tính · Giải thích".</>}
            timeText={TIME_SNAPSHOT}>
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH0}>TA PIC</th>
                  {workFields.map((w) => <th key={w.key} className={`${TH} !whitespace-normal leading-tight`} title={`${w.logic}\n— ${w.explain}`}>{w.label}</th>)}
                  <th className={`${TH} !whitespace-normal leading-tight`}>Nhãn biểu đồ: Overdue (SL | %)</th>
                  <th className={`${TH} !whitespace-normal leading-tight`}>Nhãn biểu đồ: Near Deadline (SL | %)</th>
                </tr>
              </thead>
              <tbody>
                {[...tasJob.map((t) => [t, d.work[t]] as const), ['Tổng team', wt] as const].map(([t, w]) => (
                  <tr key={t} className={t === 'Tổng team' ? erp.totalRow : erp.tr}>
                    <td className={TD0}>{t}</td>
                    {workFields.map((fld) => {
                      const jobs = w.jobs.filter(fld.filter);
                      const v = w[fld.key];
                      const tone = (fld.key === 'overdueJobs' || fld.key === 'overdueRemain') && v > 0 ? 'text-rose-700 font-semibold' : (fld.key === 'nearJobs' || fld.key === 'nearRemain') && v > 0 ? 'text-amber-700 font-semibold' : '';
                      return <NumCell key={fld.key} v={fld.isCount ? int(v) : one(v)} tip={`${t} · ${fld.label}: ${fld.isCount ? v : v.toFixed(1)}\n${fld.logic}`} className={tone} onClick={jobs.length ? () => openJobs(`${t} — ${fld.label}`, jobs) : undefined} />;
                    })}
                    <NumCell v={t !== 'Tổng team' ? lbl(w.overdueRemain, w.remain, 1) : ''} tip={`SL còn lại Overdue ${one(w.overdueRemain)} / SL còn lại ${one(w.remain)}`} className="text-slate-500" />
                    <NumCell v={t !== 'Tổng team' ? lbl(w.nearRemain, w.remain, 1) : ''} tip={`SL còn lại Near Deadline ${one(w.nearRemain)} / SL còn lại ${one(w.remain)}`} className="text-slate-500" />
                  </tr>
                ))}
                {showNotes && <NoteRows lead={1} cols={[...workFields.map((w) => ({ logic: w.logic, explain: w.explain })), { logic: 'SL còn lại Overdue | % / SL còn lại.' }, { logic: 'SL còn lại Near Deadline | % / SL còn lại.' }]} />}
              </tbody>
            </TableWrap>
          </Box>

          {/* Bảng 3, 4, 5 — đếm UV theo tháng */}
          {[
            { no: 3, id: 't3', title: 'SL đã tuyển (Hires) theo tháng', base: (l: TaCand[]) => l, parentName: '', parent: null as null | ((l: TaCand[]) => TaCand[]),
              logic: 'Tính theo TA Owner của UV. Số UV ở trạng thái Offer Accepted hoặc Onboarded, không gồm Cancelled onboard (chọn Thời gian tính 2 thì chỉ đếm UV Onboarded). Tổng kỳ = tổng các tháng thuộc kỳ đang xem.',
              explain: 'Số người TA tuyển được trong từng tháng. Ví dụ: ngày 20/11/2026 TA gửi thông tin onboard của UV A sang HCNS → tính +1 vào T11/2026.' },
            { no: 4, id: 't4', title: 'Senior+ tuyển được theo tháng', base: (l: TaCand[]) => l.filter(senior), parentName: 'SL đã tuyển', parent: (l: TaCand[]) => l,
              logic: 'Như bảng 3, chỉ đếm UV Senior+: Level Senior / Lead / Manager / Director / Head / Chief / C-level, hoặc Skill PM / PMO kể cả Junior, Middle. Nhãn biểu đồ = SL | % so với SL đã tuyển.',
              explain: 'Như bảng SL đã tuyển, nhưng chỉ đếm người tuyển cho vị trí cấp cao (Senior trở lên, hoặc PM / PMO dù level Junior, Middle). Ví dụ: ngày 20/11/2026 TA gửi thông tin onboard của UV Senior BA sang HCNS → tính +1 vào T11/2026.' },
            { no: 5, id: 't5', title: 'Senior+ tuyển được từ nguồn TA tự tìm kiếm theo tháng', base: (l: TaCand[]) => l.filter((c) => senior(c) && isTaHunt(c.source)), parentName: 'Senior+', parent: (l: TaCand[]) => l.filter(senior),
              logic: `Như bảng 4, chỉ đếm UV Senior+ có nguồn TA tự tìm kiếm: ${TA_HUNT_SOURCES.join(', ')}. Nhãn biểu đồ = SL | % so với Senior+.`,
              explain: 'Trong số UV Senior+, chỉ đếm người do TA chủ động tìm ra (LinkedIn, Networking, tìm CV trên TopCV / VNW, Facebook…), không tính UV tự nộp hồ sơ. Ví dụ: ngày 20/11/2026 TA gửi thông tin onboard của UV Senior BA (nguồn Networking) sang HCNS → tính +1 vào T11/2026.' },
          ].map((tb) => {
            const totMax = Math.max(0, ...tas.map((t) => tb.base(hiredOf(t)).length));
            return (
              <Box key={tb.no} id={tb.id} title={`${tb.no} · ${tb.title} [NĂM – cột Tổng = KỲ] — năm ${f.year}`} icon={Table2} time="hired" noPad {...bx}
                logic={tb.logic} timeText={TIME_HIRED_YEAR} explain={tb.explain}>
                <TableWrap>
                  <thead><tr><th className={TH0}>TA Owner</th>{d.months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}<th className={TH}>Tổng kỳ</th>{tb.parent && <th className={TH}>Nhãn biểu đồ (SL | % / {tb.parentName})</th>}</tr></thead>
                  <tbody>
                    {[...tasUv, null].map((t) => {
                      const year = tb.base(hiredOf(t, d.hiredYear));
                      const inK = tb.base(hiredOf(t));
                      const name = t || 'Tổng team';
                      return (
                        <tr key={name} className={t ? erp.tr : erp.totalRow}>
                          <td className={TD0}>{name}</td>
                          {d.months.map((m) => candCell(inMonth(year, m), `${name} · ${MY(m)} — bảng ${tb.no}`, `${name} · ${MY(m)}: ${inMonth(year, m).length} UV`))}
                          {candCell(inK, `${name} · kỳ đang xem — bảng ${tb.no}`, `${name}: ${inK.length} UV trong kỳ ${periodText}`, t ? dataBar(inK.length, totMax) : undefined, 'font-bold')}
                          {tb.parent && <NumCell v={lbl(inK.length, tb.parent(hiredOf(t)).length)} tip={`${inK.length} / ${tb.parent(hiredOf(t)).length} ${tb.parentName}`} className="text-slate-500" />}
                        </tr>
                      );
                    })}
                    {tb.parent && (
                      <tr className="bg-slate-50 text-[11px] text-slate-500">
                        <td className={`${erp.td} whitespace-nowrap`}>Nhãn biểu đồ (SL | %)</td>
                        {d.months.map((m) => {
                          const a = tb.base(inMonth(d.hiredYear, m)).length, c = tb.parent!(inMonth(d.hiredYear, m)).length;
                          return <NumCell key={m} v={lbl(a, c)} tip={`${a} / ${c} ${tb.parentName}`} />;
                        })}
                        <td className={TD} /><td className={TD} />
                      </tr>
                    )}
                  </tbody>
                </TableWrap>
              </Box>
            );
          })}

          {/* Bảng 6 */}
          <Box id="t6" title={`6 · Tỷ lệ Pass thử việc theo tháng [NĂM – cột Tổng = KỲ] — năm ${f.year}`} icon={Table2} time="prob" noPad {...bx}
            logic="Tính theo TA Owner của UV. Chỉ tính UV đã có kết quả thử việc (Official Employee hoặc Left in Probation); UV đang thử việc chưa được tính. % Pass TV = Official Employee / (Official Employee + Left in Probation). Tổng kỳ = Pass TV / Hết TV trong kỳ đang xem. Ô trống: tháng không có UV kết thúc thử việc. Màu chữ: từ 85% xanh, 70% đến dưới 85% vàng, dưới 70% đỏ."
            timeText={TIME_PROB_YEAR}
            explain={<>Chỉ xét UV đã kết thúc thử việc. Hết TV = số người đã có kết quả (ký chính thức hoặc nghỉ trong thử việc); Pass TV = số người được ký chính thức.<br />Rê chuột vào từng ô để xem số UV hết thử việc và số UV pass thử việc; bấm để mở danh sách.</>}>
            {(() => {
              const hetMax = Math.max(0, ...tas.map((t) => probBy(t).length));
              return (
                <TableWrap>
                  <thead><tr><th className={TH0}>TA Owner</th>{d.months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}<th className={TH}>Tổng kỳ</th><th className={TH}>Hết TV (UV)</th><th className={TH}>Pass TV (UV)</th><th className={TH}>Nhãn biểu đồ (Pass | %)</th></tr></thead>
                  <tbody>
                    {[...tasUv, null].map((t) => {
                      const name = t || 'Tổng team';
                      const k = probBy(t);
                      return (
                        <tr key={name} className={t ? erp.tr : erp.totalRow}>
                          <td className={TD0}>{name}</td>
                          {d.months.map((m) => {
                            const l = probBy(t, d.probYear).filter((c) => c.probationDate.startsWith(m));
                            const v = passPct(l) ?? 0;
                            const tone = l.length && t ? (v >= 0.85 ? 'text-emerald-700' : v >= 0.7 ? 'text-amber-700' : 'text-rose-700 font-semibold') : '';
                            return <NumCell key={m} v={l.length ? pct0(v) : ''} tip={`${name} · ${MY(m)}\nHết TV: ${l.length} UV\nPass TV: ${pass(l).length} UV (Official Employee)\nLeft in Probation: ${l.length - pass(l).length} UV\n% Pass = ${pass(l).length} / ${l.length} = ${pct1(v)}`}
                              className={tone} onClick={l.length ? () => open(`${name} · ${MY(m)} — Hết thử việc`, l) : undefined} />;
                          })}
                          <NumCell v={k.length ? <PctTag v={passPct(k)} good={0.85} warn={0.7} /> : ''} className="text-center" tip={`${name} · kỳ đang xem\nPass TV ${pass(k).length} / Hết TV ${k.length} = ${pct1(passPct(k)) || '-'}`} />
                          {candCell(k, `${name} — Hết thử việc (kỳ)`, `Hết TV: ${k.length} UV (Official Employee + Left in Probation)`, t ? dataBar(k.length, hetMax) : undefined)}
                          {candCell(pass(k), `${name} — Pass thử việc (kỳ)`, `Pass TV: ${pass(k).length} UV Official Employee`)}
                          <NumCell v={lbl(pass(k).length, k.length)} tip={`Pass TV ${pass(k).length} | % / Hết TV ${k.length}`} className="text-slate-500" />
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              );
            })()}
          </Box>

          {/* Bảng 7 */}
          <Box id="t7" title="7 · Số UV qua các vòng [KỲ]" icon={Table2} time="input" noPad {...bx}
            logic={<>Mọi cột ghi nhận cho TA Owner (người gán UV vào request; người gán không phải TA thì tính cho TA PIC của request). Tổng CV đã xử lý và CV Apply đếm cùng danh sách trạng thái nên bằng nhau; UV đang ở Applied chỉ có trong CV Input mới của Funnel. Mỗi vòng đếm UV theo danh sách trạng thái ở Logic từng cột; UV đang đi tiếp (đang chờ phỏng vấn, Offering, Offer Accepted…) chưa được đếm. UV ứng tuyển nhiều job chỉ đếm 1 người, lấy job đi xa nhất. Cột Time to Fill lấy UV đã tuyển trong kỳ theo Thời gian tính. Onboard chỉ đếm UV Onboarded, khác SL đã tuyển ở bảng 3. Accepted gồm Cancelled onboard và Onboarded, chưa gồm Offer Accepted. Riêng cột Hủy nhận việc lấy UV có ngày đồng ý offer nằm trong kỳ. Time to Fill TB tô đỏ khi chậm hơn trung bình team trên 10%.<br />Danh sách trạng thái từng cột: bật "Hiện Logic · Thời gian tính · Giải thích".</>}
            timeText={TIME_INPUT}>
            {(() => {
              const onbMax = Math.max(0, ...tas.map((t) => funnelBy(t, 'Onboard').length));
              // Hủy nhận việc: theo ngày UV đồng ý offer nằm trong kỳ (D-7), khác các cột khác (ngày nhập UV)
              const cancelledAll = d.cands.filter((c) => c.stage === 'Cancelled Onboard' && d.inPeriod(c.acceptDate));
              const cancelled = (t: string | null) => (t ? byTa(cancelledAll, t) : cancelledAll);
              return (
                <TableWrap>
                  <thead><tr><th className={TH0}>TA Owner</th><th className={TH}>Tổng CV đã xử lý</th>{FUNNEL.slice(1).map((s) => <th key={s} className={TH}>{s}</th>)}<th className={TH}>Onboard / CV Apply</th><th className={TH}>Accepted / Offer</th><th className={`${TH} !whitespace-normal leading-tight`}>Time to Fill TB (ngày)</th><th className={`${TH} !whitespace-normal leading-tight`}>Hủy nhận việc (Cancelled onboard)</th></tr></thead>
                  <tbody>
                    {[...tasUv, null].map((t) => {
                      const name = t || 'Tổng team';
                      const n = (s: FunnelStep) => funnelBy(t, s).length;
                      const tt = tth(t);
                      const slow = !!t && tt.value != null && tthTeam.value != null && tt.value > tthTeam.value * 1.1;
                      return (
                        <tr key={name} className={t ? erp.tr : erp.totalRow}>
                          <td className={TD0}>{name}</td>
                          {candCell(processedBy(t), `${name} — Tổng CV đã xử lý`, `${name} · Tổng CV đã xử lý: ${processedBy(t).length} UV`)}
                          {FUNNEL.slice(1).map((s) => candCell(funnelBy(t, s), `${name} — ${s}`, `${name} · ${s}: ${n(s)} UV`, s === 'Onboard' && t ? dataBar(n(s), onbMax) : undefined))}
                          <NumCell v={pct1(ratio(n('Onboard'), n('CV Apply')))} tip={`Onboard ${n('Onboard')} / CV Apply ${n('CV Apply')}`} />
                          <NumCell v={pct1(ratio(n('Accepted'), n('Offer')))} tip={`Accepted ${n('Accepted')} / Offer ${n('Offer')}\n(Accepted gồm Cancelled onboard, Onboarded)`} />
                          <NumCell v={one(tt.value)} tip={`TB = ${int(tt.sum)} ngày / ${tt.n} UV có đủ 2 mốc (nhận yêu cầu → accept offer)${slow ? '\nChậm hơn TB team > 10%' : ''}`} className={slow ? 'text-rose-700 font-semibold' : ''}
                            onClick={tt.n ? () => open(`${name} — Time to Fill`, d.hiredList.filter((c) => tt.ids.includes(c.id))) : undefined} />
                          {candCell(cancelled(t), `${name} — Hủy nhận việc`, `${cancelled(t).length} UV Cancelled onboard có ngày đồng ý offer trong kỳ`)}
                        </tr>
                      );
                    })}
                    {showNotes && <NoteRows lead={1} cols={T7_NOTES} />}
                  </tbody>
                </TableWrap>
              );
            })()}
          </Box>

          {/* Bảng 8 */}
          <Box id="t8" title="8 · Tỷ lệ chuyển đổi giữa các vòng [KỲ]" icon={Table2} time="input" noPad {...bx}
            logic="Mỗi cột = SL vòng sau / SL vòng trước, lấy số liệu bảng 7. Cột CV Apply / CV Input mới: CV Apply theo TA Owner, CV Input mới (như ở Funnel) theo TA Input (ô trống thì lấy người import), nên có thể vượt 100% khi TA Owner của UV không phải người nhập. Hai cột cuối là tỷ lệ cả quá trình: Onboard / CV Apply và Onboard / Pass TA Screen."
            timeText={TIME_INPUT}>
            <TableWrap>
              <thead><tr><th className={TH0}>TA Owner</th>{CONV.map(([a, c, ex]) => <th key={a + c} className={`${TH} !whitespace-normal leading-tight`} title={ex}>{a} /<br /><span className="font-normal text-slate-500">{c}</span></th>)}</tr></thead>
              <tbody>
                {[...tasUv, null].map((t) => {
                  const name = t || 'Tổng team';
                  return (
                    <tr key={name} className={t ? erp.tr : erp.totalRow}>
                      <td className={TD0}>{name}</td>
                      {CONV.map(([a, c]) => {
                        const na = funnelBy(t, a).length, nb = funnelBy(t, c).length;
                        return <NumCell key={a + c} v={pct1(ratio(na, nb))} tip={`${a} ${na} / ${c} ${nb}`} onClick={na ? () => open(`${name} — ${a}`, funnelBy(t, a)) : undefined} />;
                      })}
                    </tr>
                  );
                })}
                <tr className="bg-slate-50 text-[11px] text-slate-500">
                  <td className={`${erp.td} whitespace-nowrap`}>Nhãn biểu đồ (SL | % / vòng trước)</td>
                  {CONV.slice(0, 7).map(([a, c]) => <NumCell key={a} v={lbl(funnelBy(null, a).length, funnelBy(null, c).length)} tip={`${a} ${funnelBy(null, a).length} / ${c} ${funnelBy(null, c).length}`} />)}
                  <td className={TD} /><td className={TD} />
                </tr>
                {showNotes && <NoteRows lead={1} cols={CONV.map(([a, c, ex]) => ({ logic: c === 'CV Input mới' ? 'CV Apply (bảng 7) / CV Input mới (Funnel).' : `${a} / ${c} (số liệu bảng 7).`, explain: ex }))} />}
              </tbody>
            </TableWrap>
          </Box>

          {/* Bảng 9 */}
          <Box id="t9" title="9 · Time in stage – số ngày trung bình [KỲ]" icon={Table2} time="hired" noPad {...bx}
            logic="Tính theo TA Owner của UV, lấy UV đã tuyển trong kỳ (như bảng 3). Ngày UV đồng ý offer lấy theo ngày TA gửi thông tin onboard sang HCNS. Mỗi chặng = số ngày trung bình giữa 2 mốc; chỉ tính UV có đủ cả 2 mốc ngày (UV thiếu mốc không tính là 0). Time to Fill = từ ngày nhận yêu cầu đến ngày UV đồng ý offer. Time to Start = Time to Fill + chặng Accept → Onboard. Cycle Time = tổng 6 chặng, từ Apply đến Onboard. Chặng nào chưa có số thì Time to Start, Cycle Time hiện '-'. Số tô đỏ ở 6 chặng và Time to Fill: chậm hơn trung bình team trên 10%."
            timeText={TIME_HIRED}>
            <TableWrap>
              <thead><tr><th className={TH0}>TA Owner</th>{STAGE_STEPS.map((s) => <th key={s.key} className={TH} title={STAGE_NOTE[s.key].explain}>{s.label}</th>)}<th className={TH}>Time to Fill<br /><span className="font-normal text-slate-500">nhận yêu cầu → UV nhận offer</span></th><th className={TH}>Time to Start<br /><span className="font-normal text-slate-500">nhận yêu cầu → UV đi làm</span></th><th className={TH}>Cycle Time<br /><span className="font-normal text-slate-500">UV ứng tuyển → UV đi làm</span></th></tr></thead>
              <tbody>
                {[...tasUv, null].map((t) => {
                  const name = t || 'Tổng team';
                  const tt = tth(t);
                  return (
                    <tr key={name} className={t ? erp.tr : erp.totalRow}>
                      <td className={TD0}>{name}</td>
                      {STAGE_STEPS.map((s) => {
                        const a = stage(t, s);
                        const team = stage(null, s).value;
                        const slow = !!t && a.value != null && team != null && a.value > team * 1.1;
                        return <NumCell key={s.key} v={one(a.value)} tip={`${s.label}: TB = ${int(a.sum)} ngày / ${a.n} UV có đủ 2 mốc${slow ? '\nChậm hơn TB team > 10%' : ''}`} className={slow ? 'text-rose-700 font-semibold' : ''}
                          onClick={a.n ? () => open(`${name} — ${s.label}`, d.hiredList.filter((c) => a.ids.includes(c.id))) : undefined} />;
                      })}
                      <NumCell v={one(tt.value)} className={`font-semibold ${t && tt.value != null && tthTeam.value != null && tt.value > tthTeam.value * 1.1 ? 'text-rose-700' : ''}`} tip={`TB = ${int(tt.sum)} ngày / ${tt.n} UV có đủ 2 mốc (ngày nhận yêu cầu, ngày accept offer)`} onClick={tt.n ? () => open(`${name} — Time to Fill`, d.hiredList.filter((c) => tt.ids.includes(c.id))) : undefined} />
                      <NumCell v={one(tts(t))} className="font-semibold" tip={`Time to Fill ${one(tt.value)} + Accept → Onboard ${one(stage(t, STAGE_STEPS[5]).value)}`} />
                      <NumCell v={one(cycle(t))} className="font-semibold" tip={`Tổng 6 chặng: ${STAGE_STEPS.map((s) => one(stage(t, s).value)).join(' + ')}`} />
                    </tr>
                  );
                })}
                {showNotes && <NoteRows lead={1} cols={[...STAGE_STEPS.map((s) => STAGE_NOTE[s.key]), STAGE_NOTE.fill, STAGE_NOTE.start, STAGE_NOTE.cycle]} />}
              </tbody>
            </TableWrap>
          </Box>

          {/* Bảng 10 */}
          <Box id="t10" title={`10 · Hiệu quả nguồn tuyển – UV onboard theo nguồn theo tháng [NĂM – cột Tổng = KỲ] — năm ${f.year}`} icon={Table2} time="hired" noPad {...bx}
            logic={<>Số UV tuyển được theo nguồn tuyển của UV. Đếm cả team, không đổi khi chọn ô lọc TA.<br />• Thời gian tính 1: đếm UV Offer Accepted hoặc Onboarded, không gồm Cancelled onboard.<br />• Thời gian tính 2: chỉ đếm UV Onboarded.<br />• % Tỷ trọng = Tổng kỳ của nguồn / Tổng kỳ của mọi nguồn.<br />• Kênh: nhóm nguồn theo danh mục nguồn tuyển; nguồn Other thuộc kênh TA Hunt (TA tự tìm kiếm).</>}
            timeText={TIME_HIRED_YEAR}
            explain="Cho biết UV tuyển được đến từ kênh nào nhiều nhất, để biết nên tập trung vào kênh nào.">
            <p className="px-3 py-1.5 text-[11.5px] text-slate-600 border-b border-slate-200 bg-[#f8fafc]">Đang tính theo: <b className="text-[#1e3a5f]">{TIME_BASIS_LABEL[b]}</b> (đổi tại ô Thời gian tính)</p>
            {(() => {
              const CH: Record<string, string> = { 'TA Hunt': 'bg-teal-50 text-teal-700 border-teal-200', 'Job Portal': 'bg-sky-50 text-sky-700 border-sky-200', Refer: 'bg-violet-50 text-violet-700 border-violet-200', Vendor: 'bg-slate-50 text-slate-600 border-slate-200' };
              return (
                <TableWrap>
                  <thead><tr><th className={TH0}>Nguồn tuyển</th>{d.months.map((m) => <th key={m} className={TH}>{T(m)}</th>)}<th className={TH}>Tổng kỳ</th><th className={TH}>% Tỷ trọng (kỳ)</th><th className={`${erp.th} text-left`}>Kênh (Nguồn 2)</th></tr></thead>
                  <tbody>
                    {SOURCES.map((s) => {
                      const y = d.sourceYear.filter((c) => c.source === s.name);
                      const k = d.sourceList.filter((c) => c.source === s.name);
                      const share = ratio(k.length, d.sourceList.length);
                      return (
                        <tr key={s.name} className={erp.tr}>
                          <td className={`${erp.td} whitespace-nowrap`}>{s.name}</td>
                          {d.months.map((m) => candCell(inMonth(y, m), `${s.name} · ${MY(m)}`, `${s.name} · ${MY(m)}: ${inMonth(y, m).length} UV`))}
                          {candCell(k, `${s.name} — kỳ đang xem`, `${s.name}: ${k.length} UV trong kỳ`, undefined, 'font-bold')}
                          <NumCell v={k.length ? pct0(share) : '-'} tip={`${k.length} / ${d.sourceList.length} UV của cả team`} style={dataBar(share || 0, 1)} />
                          <td className={erp.td}><Pill cls={CH[s.channel]}>{s.channel}</Pill></td>
                        </tr>
                      );
                    })}
                    <tr className={erp.totalRow}>
                      <td className={TD0}>Tổng</td>
                      {d.months.map((m) => candCell(inMonth(d.sourceYear, m), `Mọi nguồn · ${MY(m)}`, `${inMonth(d.sourceYear, m).length} UV`))}
                      {candCell(d.sourceList, 'Mọi nguồn — kỳ đang xem', `${d.sourceList.length} UV`)}
                      <td className={TD}>{d.sourceList.length ? '100%' : '-'}</td>
                      <td className={erp.td} />
                    </tr>
                  </tbody>
                </TableWrap>
              );
            })()}
          </Box>
        </>
      )}

      {/* Phân quyền */}
      {/* @an-giao-dien CHỈ-PROTOTYPE: khối "Phân quyền — Dashboard team TA" chỉ để tra cứu ma trận quyền trên prototype; hệ thống thật cấp quyền ở Quản trị › Vai trò, không có khối này trên màn. */}
      <Panel title="Phân quyền — Dashboard team TA" icon={ShieldCheck} noPad collapsible defaultOpen={false}
        footer="Cấp quyền ở Quản trị › Vai trò.">
        <TableWrap>
          <thead><tr><th className={TH0}>Quyền</th><th className={`${erp.th} text-left`}>Key</th>{(['TAM', 'TA', 'BOD'] as Role[]).map((r) => <th key={r} className={TH}>{r}</th>)}</tr></thead>
          <tbody>
            {PERMS.map((p) => (
              <tr key={p.key} className={erp.tr}>
                <td className={erp.td}>{p.label}</td>
                <td className={`${erp.td} ${erp.code}`}>{p.key}</td>
                {(['TAM', 'TA', 'BOD'] as Role[]).map((r) => <td key={r} className={`${erp.td} text-center`}>{p.roles.includes(r) ? <span className="text-emerald-700 font-bold">✓</span> : <span className="text-slate-300">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Panel>

      {drill && <DrillModal drill={drill} jobOf={d.jobOf} canExport={bx.canExport} onClose={() => setDrill(null)} />}
      {rpOpen && (
        <RpModal rp={rp} year={f.year} onClose={() => setRpOpen(false)} onSave={(x) => { setRp(x); setRpOpen(false); setToast(`Đã lưu điểm RP năm ${f.year}.`); setTimeout(() => setToast(''), 2500); }} />
      )}
      {toast && <div className="fixed top-5 right-5 z-[1001] bg-[#1e3a5f] text-white px-4 py-2.5 rounded-[4px] shadow-lg text-[12px] font-semibold">{toast}</div>}
      <FloatTip tip={hoverTip} />
    </ErpPage>
    </TipCtx.Provider>
  );
};

const CONV: [FunnelStep, FunnelStep, string][] = [
  ['CV Apply', 'CV Input mới', 'Bao nhiêu % hồ sơ nhập lên đã ứng tuyển vào job (CV Apply theo TA Owner, CV Input mới theo TA Input).'],
  ['Pass TA Screen', 'CV Apply', 'Bao nhiêu % hồ sơ ứng tuyển được TA lọc đạt.'],
  ['Pass HM Screen', 'Pass TA Screen', 'Bao nhiêu % hồ sơ TA gửi được Khối / BP duyệt.'],
  ['Pass Interview', 'Pass HM Screen', 'Bao nhiêu % UV được duyệt CV đã phỏng vấn đạt.'],
  ['Offer', 'Pass Interview', 'Bao nhiêu % UV phỏng vấn đạt được gửi offer.'],
  ['Accepted', 'Offer', 'Bao nhiêu % UV nhận offer đã đồng ý.'],
  ['Onboard', 'Accepted', 'Bao nhiêu % UV đồng ý offer thực sự đi làm.'],
  ['Onboard', 'CV Apply', 'Từ đầu đến cuối: bao nhiêu % hồ sơ ứng tuyển thành người đi làm.'],
  ['Onboard', 'Pass TA Screen', 'Bao nhiêu % hồ sơ TA lọc đạt thành người đi làm (đo chất lượng lọc CV).'],
];
const st = (k: Exclude<FunnelStep, 'CV Input mới'>) => `Số UV ở các trạng thái: ${FUNNEL_STAGES[k].map((x) => (x === 'Cancelled Onboard' ? 'Cancelled onboard' : x)).join(', ')}.`;
/** Ghi chú từng cột bảng 7 (theo file mẫu). */
const T7_NOTES: ColNote[] = [
  { logic: `Số UV ở các trạng thái: ${PROCESSED_STAGES.map((x) => (x === 'Cancelled Onboard' ? 'Cancelled onboard' : x)).join(', ')}.`, explain: 'Số hồ sơ nhập trong kỳ đã có kết quả xử lý hoặc đang Pending.' },
  { logic: st('CV Apply'), explain: 'Số hồ sơ đã ứng tuyển vào job.' },
  { logic: st('Pass TA Screen'), explain: 'Số hồ sơ TA lọc đạt và đã có kết quả ở các vòng sau.' },
  { logic: st('Pass HM Screen'), explain: 'Số hồ sơ được Khối / BP duyệt CV đạt.' },
  { logic: st('Pass Interview'), explain: 'Số UV phỏng vấn đạt.' },
  { logic: st('Offer'), explain: 'Số UV được gửi offer.' },
  { logic: st('Accepted'), explain: 'Số UV đồng ý nhận offer, kể cả UV sau đó hủy nhận việc.' },
  { logic: st('Onboard'), explain: 'Số UV đã đi làm.' },
  { logic: 'Onboard / CV Apply.', explain: 'Trong số UV apply, bao nhiêu % đi làm.' },
  { logic: 'Accepted / Offer, lấy đúng số của 2 cột bên trái.', explain: 'Trong số UV nhận offer, bao nhiêu % đồng ý.' },
  { logic: 'Số ngày trung bình từ ngày nhận yêu cầu đến ngày TA gửi thông tin onboard sang HCNS (như bảng 9).', time: 'Theo Thời gian tính: UV đã tuyển trong kỳ, không theo ngày nhập UV.', explain: 'Trung bình mất bao nhiêu ngày từ lúc nhận yêu cầu đến khi UV đồng ý offer.' },
  { logic: 'Số UV ở trạng thái Cancelled onboard (đã đồng ý offer nhưng hủy onboard) có ngày đồng ý offer nằm trong kỳ đang xem — khác các cột khác tính theo ngày nhập UV. Không tính vào SL đã tuyển.', explain: 'Số UV đã đồng ý nhận việc nhưng sau đó hủy, không đi làm.' },
];
/** Ghi chú từng cột bảng 9 (theo file mẫu). */
const STAGE_NOTE: Record<string, ColNote> = {
  apply: { logic: 'Số ngày trung bình từ UV Apply đến Pass TA Screen. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Trung bình bao nhiêu ngày từ khi UV ứng tuyển đến khi TA lọc đạt.' },
  ta: { logic: 'Số ngày trung bình từ Pass TA Screen đến Pass HM Screen. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Khối / BP mất bao nhiêu ngày để duyệt CV TA gửi.' },
  hm: { logic: 'Số ngày trung bình từ Pass HM Screen đến ngày Interview. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Bao nhiêu ngày từ khi CV được duyệt đến ngày phỏng vấn.' },
  intv: { logic: 'Số ngày trung bình từ Interview vòng cuối đến Offer. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Bao nhiêu ngày từ phỏng vấn vòng cuối đến khi gửi offer.' },
  offer: { logic: 'Số ngày trung bình từ Offer đến ngày UV đồng ý offer. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'UV mất bao nhiêu ngày để trả lời offer.' },
  accept: { logic: 'Số ngày trung bình từ ngày UV đồng ý offer đến ngày Onboard. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Từ khi UV đồng ý đến ngày đi làm.' },
  fill: { logic: 'Số ngày trung bình từ ngày nhận yêu cầu tuyển dụng đến ngày UV đồng ý offer. Chỉ tính UV có đủ cả 2 mốc ngày.', explain: 'Từ lúc nhận yêu cầu tuyển đến khi UV đồng ý offer.' },
  start: { logic: 'Time to Fill + chặng Accept → Onboard.', explain: 'Từ lúc nhận yêu cầu tuyển đến khi UV đi làm.' },
  cycle: { logic: 'Tổng 6 chặng, từ Apply đến Onboard.', explain: 'Từ khi UV ứng tuyển đến khi UV đi làm.' },
};
