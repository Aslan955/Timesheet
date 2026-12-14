/**
 * Tổng hợp công (Timekeeping) — khung Erp như màn Công nợ phải thu.
 *  Tab 1 "Bảng công tháng": tổng hợp / lưu / khoá từng dòng + thanh CHỐT CÔNG THÁNG (brainstorm chot-cong-thang, 11/12/2026):
 *   chốt ⇒ khoá toàn bộ bảng công tháng, lưu mốc chốt; mở chốt bắt buộc lý do, chặn khi kỳ lương tháng đó đã khoá.
 *  Tab 2 "Công phát sinh sau chốt": AttendanceLateReport.
 *  Kỳ công = tháng dương lịch (01 → cuối tháng), công chuẩn = số ngày thứ 2–6 — như bảng công trong code.
 */
import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarCheck, CheckCircle2, Download, FileClock, History, Lock, RefreshCw, Save, Search, ShieldCheck, Unlock, Upload } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { PagedRows } from './erp/Paging';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { AttModal, AttendanceLateReport, Flash, MonthField } from './AttendanceLateReport';
import { ClosingLog, addMonths, buildReport, closeMonth, fmtDateTime, fmtMonth, reopenMonth, setPayrollLocked, standardDays, useClosing } from '../business/attendanceClosingStore';

interface EmployeeSummary {
  id: string; // STT
  employeeId: string;
  fullName: string;
  division: string;
  department: string;
  shop: string;
  group: string;
  line: string;
  actualWorkingDays: number;
  excusedLeaveDays: number;
  unexcusedLeaveDays: number;
  isLocked: boolean;
}

const INITIAL_SUMMARIES: EmployeeSummary[] = [
  { id: '1', employeeId: 'V00623', fullName: 'HỒ TÚ ANH', division: 'R&D Division', department: 'Software Dev', shop: 'Shop A', group: 'G1', line: 'L1', actualWorkingDays: 16.0, excusedLeaveDays: 1.5, unexcusedLeaveDays: 0.5, isLocked: false },
  { id: '2', employeeId: 'V00914', fullName: 'HỒ LONG NHẬT MAN', division: 'PMO Division', department: 'Delivery', shop: 'Shop B', group: 'G2', line: 'L1', actualWorkingDays: 21.0, excusedLeaveDays: 0.0, unexcusedLeaveDays: 0.0, isLocked: false },
  { id: '3', employeeId: 'V00437', fullName: 'ADMINISTRATOR', division: 'Corporate Division', department: 'HR Admin', shop: 'Shop A', group: 'G1', line: 'L2', actualWorkingDays: 21.0, excusedLeaveDays: 0.0, unexcusedLeaveDays: 0.0, isLocked: true },
  { id: '4', employeeId: 'V00497', fullName: 'NGUYỄN VĂN USER', division: 'Operations Division', department: 'Onsite Client', shop: 'Shop C', group: 'G4', line: 'L3', actualWorkingDays: 20.0, excusedLeaveDays: 1.0, unexcusedLeaveDays: 0.0, isLocked: false },
  { id: '5', employeeId: 'V00188', fullName: 'TRẦN THỊ CẨM LY', division: 'Operations Division', department: 'Back Office', shop: 'Shop B', group: 'G3', line: 'L2', actualWorkingDays: 18.0, excusedLeaveDays: 2.0, unexcusedLeaveDays: 0.5, isLocked: false },
  { id: '6', employeeId: 'V00245', fullName: 'VŨ ĐỨC HẢI', division: 'R&D Division', department: 'Hardware Dev', shop: 'Shop C', group: 'G1', line: 'L1', actualWorkingDays: 21.0, excusedLeaveDays: 0.0, unexcusedLeaveDays: 0.0, isLocked: true },
  { id: '7', employeeId: 'V00311', fullName: 'LÊ HOÀNG NAM', division: 'QA Division', department: 'Quality Testing', shop: 'Shop B', group: 'G2', line: 'L4', actualWorkingDays: 21.0, excusedLeaveDays: 0.0, unexcusedLeaveDays: 0.0, isLocked: false },
  { id: '8', employeeId: 'V00712', fullName: 'PHẠM TIẾN ĐẠT', division: 'PMO Division', department: 'Project Manager', shop: 'Shop A', group: 'G3', line: 'L3', actualWorkingDays: 18.0, excusedLeaveDays: 3.0, unexcusedLeaveDays: 0.0, isLocked: false },
  { id: '9', employeeId: 'V00501', fullName: 'ĐỖ THỊ MAI', division: 'Corporate Division', department: 'Finance Office', shop: 'Shop A', group: 'G1', line: 'L1', actualWorkingDays: 21.0, excusedLeaveDays: 0.0, unexcusedLeaveDays: 0.0, isLocked: false },
  { id: '10', employeeId: 'V00882', fullName: 'HOÀNG VĂN THÁI', division: 'QA Division', department: 'Automation QA', shop: 'Shop C', group: 'G2', line: 'L2', actualWorkingDays: 19.5, excusedLeaveDays: 1.0, unexcusedLeaveDays: 0.5, isLocked: false },
];

const CRUMBS = ['Timekeeping', 'Tổng hợp công'];
const DEFAULT_MONTH = '2026-11';
const d1 = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
/** Chu kỳ tính công = tháng dương lịch. */
const cycleText = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(y, mo, 0).getDate();
  return `01/${String(mo).padStart(2, '0')}/${y} – ${last}/${String(mo).padStart(2, '0')}/${y}`;
};

export const AttendanceSummaryPage: React.FC = () => {
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };

  const [data, setData] = useState<EmployeeSummary[]>(INITIAL_SUMMARIES);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [fDiv, setFDiv] = useState('');
  const [fDept, setFDept] = useState('');
  const [month, setMonth] = useState(DEFAULT_MONTH);
  const [std, setStd] = useState(standardDays(DEFAULT_MONTH));
  const [optAutoSave, setOptAutoSave] = useState(true);
  const [optLockAfter, setOptLockAfter] = useState(false);
  const [aggregating, setAggregating] = useState(false);

  // Chốt công tháng + báo cáo công phát sinh sau chốt
  const cs = useClosing();
  const [tab, setTab] = useState<'sheet' | 'late'>('sheet');
  const [period, setPeriod] = useState(addMonths(DEFAULT_MONTH, 1));
  const [dlg, setDlg] = useState<null | 'close' | 'reopen' | 'logs'>(null);
  const [reason, setReason] = useState('');
  const closing = cs.closings[month];
  const closed = !!closing;
  const payrollLocked = !!cs.payrollLocked[month];
  const lateTodo = buildReport(cs, period).filter((r) => r.status !== 'done').length;
  const isLocked = (r: EmployeeSummary) => closed || r.isLocked;
  const closedMsg = `Tháng ${fmtMonth(month)} đã chốt công — mở chốt tháng trước khi khoá, mở khoá hoặc sửa từng người.`;
  const reopenDrop = cs.changes.filter((c) => c.days[0]?.date.startsWith(month) && !cs.processed[`${c.empId}|${month}`]).length;
  const logs = cs.logs.filter((l) => l.month === month).slice().reverse();

  const pickMonth = (m: string) => {
    setMonth(m);
    setStd(standardDays(m));
    setSelectedIds([]);
  };

  // Lọc
  const divOpts = useMemo(() => [...new Set(data.map((r) => r.division))].sort(), [data]);
  const deptOpts = useMemo(() => [...new Set(data.filter((r) => !fDiv || r.division === fDiv).map((r) => r.department))].sort(), [data, fDiv]);
  const needle = q.trim().toLowerCase();
  const base = useMemo(
    () => data.filter((r) => (!needle || r.fullName.toLowerCase().includes(needle) || r.employeeId.toLowerCase().includes(needle)) && (!fDiv || r.division === fDiv) && (!fDept || r.department === fDept)),
    [data, needle, fDiv, fDept],
  );
  const getters = useMemo(
    () => ({
      division: (r: EmployeeSummary) => r.division,
      department: (r: EmployeeSummary) => r.department,
      lock: (r: EmployeeSummary) => (r.isLocked ? 'Đã khoá' : 'Đang mở'),
    }),
    [],
  );
  const LABEL: Record<string, string> = { division: 'Division', department: 'Department', lock: 'Khoá' };
  const colF = useColumnFilters<EmployeeSummary>(base, getters);
  const rows = colF.rows;
  const sum = (xs: EmployeeSummary[], f: (r: EmployeeSummary) => number) => xs.reduce((s, r) => s + f(r), 0);
  const lockedCount = base.filter(isLocked).length;
  const unexcused = sum(base, (r) => r.unexcusedLeaveDays);
  const scopeText = [fDiv || 'Tất cả division', fDept].filter(Boolean).join(' · ');

  // Thao tác bảng công
  const aggregate = () => {
    setAggregating(true);
    setTimeout(() => {
      setData((d) =>
        d.map((r) => {
          if (isLocked(r) || !base.includes(r)) return r;
          return { ...r, actualWorkingDays: +(std - Math.random() * 2).toFixed(1), excusedLeaveDays: +(Math.random() * 1.5).toFixed(1), unexcusedLeaveDays: +(Math.random() * 0.5).toFixed(1), isLocked: optLockAfter || r.isLocked };
        }),
      );
      setAggregating(false);
      flash(closed ? closedMsg : `Đã tổng hợp công tháng ${fmtMonth(month)}${optAutoSave ? ' và lưu' : ''}`, closed ? 'error' : 'ok');
    }, 900);
  };
  const lockSelected = (lock: boolean) => {
    if (closed) return flash(closedMsg, 'error');
    if (!selectedIds.length) return flash(`Vui lòng chọn ít nhất một nhân viên để ${lock ? 'khoá' : 'mở khoá'}.`, 'error');
    setData((d) => d.map((r) => (selectedIds.includes(r.id) ? { ...r, isLocked: lock } : r)));
    flash(`Đã ${lock ? 'khoá' : 'mở khoá'} bảng công của ${selectedIds.length} nhân viên`);
  };
  const toggleRow = (r: EmployeeSummary) => {
    if (closed) return flash(closedMsg, 'error');
    setData((d) => d.map((x) => (x.id === r.id ? { ...x, isLocked: !x.isLocked } : x)));
    flash(`Đã ${r.isLocked ? 'mở khoá' : 'khoá'} bảng công của ${r.fullName}`);
  };
  const editCell = (r: EmployeeSummary, field: 'actualWorkingDays' | 'excusedLeaveDays' | 'unexcusedLeaveDays', v: string) => {
    if (isLocked(r)) return;
    const n = parseFloat(v.replace(',', '.'));
    if (isNaN(n) || n < 0 || n > 31) return;
    setData((d) => d.map((x) => (x.id === r.id ? { ...x, [field]: n } : x)));
  };

  // Chốt / mở chốt
  const doClose = () => {
    closeMonth(month);
    setData((d) => d.map((r) => ({ ...r, isLocked: true })));
    setDlg(null);
    flash(`Đã chốt công tháng ${fmtMonth(month)} lúc ${fmtDateTime(new Date().toISOString())}`);
  };
  const doReopen = () => {
    if (payrollLocked) return flash(`Không thể mở chốt: kỳ lương tháng ${fmtMonth(month)} đã khoá.`, 'error');
    if (!reason.trim()) return flash('Vui lòng nhập lý do mở chốt.', 'error');
    reopenMonth(month, reason.trim());
    setData((d) => d.map((r) => ({ ...r, isLocked: false })));
    setDlg(null);
    setReason('');
    flash(`Đã mở chốt công tháng ${fmtMonth(month)} — bảng công mở để tính lại`);
  };

  const th = `${erp.th} border-t-0 align-middle`;
  const thF = (label: string, key: string, cls = '') => (
    <th className={`${th} ${cls}`}>
      <span className="inline-flex items-center gap-1">
        {label}
        {colF.funnel(key, label)}
      </span>
    </th>
  );
  const allSel = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));
  const cell = (r: EmployeeSummary, field: 'actualWorkingDays' | 'excusedLeaveDays' | 'unexcusedLeaveDays', cls: string) =>
    isLocked(r) ? (
      <span className={cls}>{d1(r[field])}</span>
    ) : (
      <input defaultValue={r[field]} key={`${r.id}-${field}-${r[field]}`} onBlur={(e) => editCell(r, field, e.target.value)} className={`${erp.input} h-6 w-16 text-right ${cls}`} />
    );

  return (
    <ErpPage>
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`}>
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}

      <ErpTitleBar
        crumbs={CRUMBS}
        title={
          <>
            Tổng hợp công
            {tab === 'sheet' && (closed ? <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300" icon={ShieldCheck}>Đã chốt công {fmtMonth(month)}</Tag> : <Tag cls="bg-amber-50 text-amber-800 border-amber-300" icon={Unlock}>Đang mở {fmtMonth(month)}</Tag>)}
          </>
        }
        actions={
          tab !== 'sheet' ? undefined : (
            <>
              <Btn icon={History} onClick={() => setDlg('logs')} data-testid="att-logs">
                Lịch sử chốt
              </Btn>
              <Btn icon={Upload} onClick={() => flash('Mở cổng import file bảng công — tải file mẫu để nhập dữ liệu.')}>
                Nhập dữ liệu
              </Btn>
              <Btn icon={Download} onClick={() => flash(`Đã xuất bảng công tháng ${fmtMonth(month)} ra Excel`)}>
                Xuất Excel
              </Btn>
              {closed ? (
                <Btn
                  icon={Unlock}
                  onClick={() => (payrollLocked ? flash(`Không thể mở chốt: kỳ lương tháng ${fmtMonth(month)} đã khoá.`, 'error') : setDlg('reopen'))}
                  disabled={payrollLocked}
                  title={payrollLocked ? 'Kỳ lương tháng này đã khoá — không mở chốt được' : 'Mở chốt để tính lại bảng công'}
                  data-testid="att-reopen"
                >
                  Mở chốt
                </Btn>
              ) : (
                <Btn variant="primary" icon={Lock} onClick={() => setDlg('close')} data-testid="att-close">
                  Chốt công tháng {fmtMonth(month)}
                </Btn>
              )}
            </>
          )
        }
        meta={
          tab !== 'sheet'
            ? undefined
            : [
                { label: 'Kỳ công', value: `Tháng ${fmtMonth(month)}` },
                { label: 'Chu kỳ tính công', value: cycleText(month) },
                { label: 'Công chuẩn', value: `${standardDays(month)} công` },
                { label: 'Chốt lúc', value: closed ? `${fmtDateTime(closing!.closedAt)} · ${closing!.closedBy}` : 'Chưa chốt' },
                { label: 'Kỳ lương', value: payrollLocked ? 'Đã khoá' : 'Chưa khoá' },
              ]
        }
        notice={
          tab !== 'sheet' ? undefined : (
            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-[11.5px] ${closed ? 'bg-emerald-50/70 text-emerald-900' : 'bg-amber-50/70 text-amber-900'}`} data-testid="att-closing-info">
              {closed ? <ShieldCheck size={13} className="shrink-0" /> : <Unlock size={13} className="shrink-0" />}
              <span>
                {closed ? (
                  <>
                    Toàn bộ bảng công tháng {fmtMonth(month)} đã khoá. Timesheet được duyệt / từ chối sau mốc chốt vào tab <b>Công phát sinh sau chốt</b> của kỳ {fmtMonth(addMonths(month, 1))}.
                  </>
                ) : (
                  <>Số công còn thay đổi theo timesheet được duyệt. Rà xong thì bấm <b>Chốt công tháng {fmtMonth(month)}</b> để lấy số tính lương.</>
                )}
              </span>
              <label className="ml-auto inline-flex items-center gap-1.5 text-violet-700 font-semibold cursor-pointer" title="Chỉ có trong prototype">
                <input type="checkbox" checked={payrollLocked} onChange={(e) => setPayrollLocked(month, e.target.checked)} className="accent-violet-600" />
                Giả lập: kỳ lương tháng {fmtMonth(month)} đã khoá
              </label>
            </div>
          )
        }
      />

      <FolderTabs
        tabs={[
          { key: 'sheet', label: 'Bảng công tháng', icon: CalendarCheck },
          {
            key: 'late',
            label: (
              <>
                Công phát sinh sau chốt
                {lateTodo > 0 && <span className="ml-1 px-1.5 rounded-[3px] bg-rose-600 text-white text-[10.5px] font-bold leading-4">{lateTodo}</span>}
              </>
            ),
            icon: FileClock,
          },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'late' ? (
        <AttendanceLateReport period={period} onPeriodChange={setPeriod} flash={flash} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="att-kpis">
            <KpiBox label="Nhân sự trong bảng công" value={base.length} valueText={`${base.length}`} badge={`${lockedCount} đã khoá`} tone={closed || lockedCount === base.length ? 'good' : 'neutral'} sub={scopeText} />
            <KpiBox label="Tổng công làm việc thực tế" value={d1(sum(base, (r) => r.actualWorkingDays))} badge="công" sub={`Công chuẩn ${std} công / người`} />
            <KpiBox label="Nghỉ có phép" value={d1(sum(base, (r) => r.excusedLeaveDays))} badge="ngày" sub="Phép năm, lễ và nghỉ có lương" />
            <KpiBox label="Nghỉ không phép" value={<span className={unexcused ? 'text-rose-700' : ''}>{d1(unexcused)}</span>} badge="ngày" tone={unexcused ? 'bad' : 'good'} sub={unexcused ? `${base.filter((r) => r.unexcusedLeaveDays > 0).length} nhân sự có nghỉ không phép` : 'Không có nghỉ không phép'} />
          </div>

          <Panel
            title={`Bảng tổng hợp công tháng ${fmtMonth(month)}`}
            icon={CalendarCheck}
            noPad
            footer={`Số ngày làm việc thực tế tính từ timesheet đã duyệt (mỗi ngày tối đa 8 giờ, công = giờ / 8, không vượt công chuẩn) · Dòng đã khoá không tổng hợp lại · Tháng đã chốt công: mọi dòng khoá, không sửa được tới khi mở chốt · ĐVT: ngày công.`}
          >
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
              <span className="relative">
                <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã / tên nhân viên…" className={`${erp.input} h-7 w-56 pl-7`} />
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                Kỳ công
                <MonthField value={month} onChange={pickMonth} testId="att-month" />
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                Division
                <SearchSelect value={fDiv} onChange={(v) => (setFDiv(v), setFDept(''))} options={divOpts.map((d) => ({ value: d, label: d }))} allLabel="Tất cả" placeholder="Tìm division…" className="w-44" menuWidth={220} />
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                Department
                <SearchSelect value={fDept} onChange={setFDept} options={deptOpts.map((d) => ({ value: d, label: d }))} allLabel="Tất cả" placeholder="Tìm department…" className="w-44" menuWidth={220} />
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                Công chuẩn
                <input value={std} onChange={(e) => setStd(Math.max(1, Math.min(31, Number(e.target.value) || 0)))} className={`${erp.input} h-7 w-14 text-right`} disabled={closed} />
              </span>
              {(fDiv || fDept || q) && (
                <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setFDiv(''), setFDept(''), setQ(''))}>
                  Bỏ lọc
                </button>
              )}
              <span className="ml-auto flex items-center gap-1.5">
                <Btn variant="primary" icon={RefreshCw} className="h-7 !px-2.5 text-[11.5px]" onClick={aggregate} disabled={aggregating || closed} title={closed ? closedMsg : 'Tính lại công cho các dòng chưa khoá'}>
                  {aggregating ? 'Đang tổng hợp…' : 'Tổng hợp công'}
                </Btn>
                <Btn variant="success" icon={Save} className="h-7 !px-2.5 text-[11.5px]" onClick={() => flash(`Đã lưu bảng công tháng ${fmtMonth(month)}`)} disabled={closed}>
                  Lưu
                </Btn>
                <Btn icon={Lock} className="h-7 !px-2.5 text-[11.5px]" onClick={() => lockSelected(true)} disabled={closed}>
                  Khoá dòng chọn
                </Btn>
                <Btn icon={Unlock} className="h-7 !px-2.5 text-[11.5px]" onClick={() => lockSelected(false)} disabled={closed}>
                  Mở khoá dòng chọn
                </Btn>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 border-b border-slate-200 bg-slate-50 text-[11.5px] text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={optAutoSave} onChange={(e) => setOptAutoSave(e.target.checked)} className="accent-[#1f5fa8]" />
                Tự động lưu sau khi tổng hợp
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={optLockAfter} onChange={(e) => setOptLockAfter(e.target.checked)} className="accent-[#1f5fa8]" />
                Tự động khoá dòng sau khi tổng hợp
              </label>
              <span className="ml-auto text-slate-500">
                {rows.length} nhân viên{selectedIds.length > 0 && <> · đã chọn <b className="text-slate-700">{selectedIds.length}</b></>}
              </span>
            </div>
            {colF.active.length > 0 && (
              <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />
            )}
            <div className="overflow-auto max-h-[calc(100vh-420px)]">
              <table className={erp.table} data-testid="att-table">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className={`${th} border-l-0 w-8 text-center`}>
                      <input type="checkbox" checked={allSel} onChange={(e) => setSelectedIds(e.target.checked ? rows.map((r) => r.id) : [])} className="accent-[#1f5fa8]" />
                    </th>
                    {thF('Khoá', 'lock', 'text-center w-16')}
                    <th className={`${th} text-center w-12`}>STT</th>
                    <th className={`${th} text-left`}>Mã nhân viên</th>
                    <th className={`${th} text-left`}>Tên nhân viên</th>
                    {thF('Division', 'division', 'text-left')}
                    {thF('Department', 'department', 'text-left')}
                    <th className={`${th} text-center`}>Kỳ công tháng</th>
                    <th className={`${th} text-right`}>Số ngày làm việc thực tế</th>
                    <th className={`${th} text-right`}>Số ngày nghỉ có phép</th>
                    <th className={`${th} border-r-0 text-right`}>Số ngày nghỉ không phép</th>
                  </tr>
                </thead>
                <tbody>
                  <PagedRows rows={rows} render={(r: EmployeeSummary, i) => {
                    const lk = isLocked(r);
                    return (
                      <tr key={r.id} className={`${erp.tr} ${selectedIds.includes(r.id) ? '!bg-[#eaf2fc]' : ''}`} data-testid={`att-row-${r.employeeId}`}>
                        <td className={`${erp.td} border-l-0 text-center`}>
                          <input type="checkbox" checked={selectedIds.includes(r.id)} className="accent-[#1f5fa8]" onChange={(e) => setSelectedIds(e.target.checked ? [...selectedIds, r.id] : selectedIds.filter((x) => x !== r.id))} />
                        </td>
                        <td className={`${erp.td} text-center`}>
                          <button
                            type="button"
                            onClick={() => toggleRow(r)}
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-[3px] border ${lk ? 'border-rose-300 bg-rose-50 text-rose-600' : 'border-emerald-300 bg-emerald-50 text-emerald-600'} ${closed ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:brightness-95'}`}
                            title={closed ? closedMsg : lk ? 'Đã khoá — bấm để mở khoá' : 'Đang mở — bấm để khoá'}
                          >
                            {lk ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                        </td>
                        <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                        <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.employeeId}</td>
                        <td className={`${erp.td} font-semibold whitespace-nowrap`}>{r.fullName}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>{r.division}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>{r.department}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>Tháng {fmtMonth(month)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{cell(r, 'actualWorkingDays', 'font-semibold text-slate-900')}</td>
                        <td className={`${erp.td} ${erp.num}`}>{cell(r, 'excusedLeaveDays', 'text-emerald-700')}</td>
                        <td className={`${erp.td} ${erp.num} border-r-0`}>{cell(r, 'unexcusedLeaveDays', r.unexcusedLeaveDays ? 'text-rose-700' : 'text-slate-400')}</td>
                      </tr>
                    );
                  }} />
                  {!rows.length && (
                    <tr>
                      <td colSpan={11} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                        Không có nhân viên nào phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
                {rows.length > 0 && (
                  <tfoot className="sticky bottom-0">
                    <tr className={erp.totalRow}>
                      <td colSpan={8} className={`${erp.td} border-l-0`}>
                        TỔNG ({rows.length} nhân viên)
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{d1(sum(rows, (r) => r.actualWorkingDays))}</td>
                      <td className={`${erp.td} ${erp.num}`}>{d1(sum(rows, (r) => r.excusedLeaveDays))}</td>
                      <td className={`${erp.td} ${erp.num} border-r-0`}>{d1(sum(rows, (r) => r.unexcusedLeaveDays))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Panel>
        </>
      )}

      {dlg === 'close' && (
        <AttModal
          title={`Chốt công tháng ${fmtMonth(month)}`}
          icon={Lock}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="primary" icon={Lock} onClick={doClose} data-testid="att-close-ok">
                Chốt công
              </Btn>
            </>
          }
        >
          <p className="leading-5">
            Sau khi chốt, toàn bộ bảng công tháng <b>{fmtMonth(month)}</b> ({data.length} nhân viên) được khoá và dùng để tính lương.
          </p>
          <div className="px-3 py-2 rounded-[3px] border border-amber-200 bg-amber-50 text-[12px] text-amber-900 leading-5">
            Timesheet được duyệt hoặc từ chối <b>sau thời điểm chốt</b> sẽ không làm đổi bảng công tháng này mà vào <b>Công phát sinh sau chốt</b> của kỳ {fmtMonth(addMonths(month, 1))} để HCNS truy lĩnh / truy thu.
          </div>
        </AttModal>
      )}

      {dlg === 'reopen' && (
        <AttModal
          title={`Mở chốt công tháng ${fmtMonth(month)}`}
          icon={Unlock}
          onClose={() => (setDlg(null), setReason(''))}
          footer={
            <>
              <Btn onClick={() => (setDlg(null), setReason(''))}>Huỷ</Btn>
              <Btn variant="primary" icon={Unlock} onClick={doReopen} data-testid="att-reopen-ok">
                Mở chốt
              </Btn>
            </>
          }
        >
          <p className="leading-5">
            Bảng công tháng {fmtMonth(month)} được mở để tính lại; chốt lại sẽ lấy mốc thời gian mới (chốt lần trước lúc {closing && fmtDateTime(closing.closedAt)}).
          </p>
          {reopenDrop > 0 && (
            <div className="px-3 py-2 rounded-[3px] border border-amber-200 bg-amber-50 text-[12px] text-amber-900 leading-5">
              Có <b>{reopenDrop}</b> khoản công phát sinh sau chốt <b>chưa xử lý</b> của tháng này — sẽ được gộp lại vào bảng công khi tính lại. Khoản đã xử lý vẫn giữ trên báo cáo.
            </div>
          )}
          <FormRow label="Lý do mở chốt" required hint={`${reason.length}/500`}>
            <textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 500))} rows={3} className={`${erp.inputFull} h-auto py-1.5`} placeholder="Vd: bổ sung đơn nghỉ phép HR nhập thiếu" data-testid="att-reopen-reason" />
          </FormRow>
        </AttModal>
      )}

      {dlg === 'logs' && (
        <AttModal title={`Lịch sử chốt công tháng ${fmtMonth(month)}`} icon={History} onClose={() => setDlg(null)} width="max-w-2xl" footer={<Btn onClick={() => setDlg(null)}>Đóng</Btn>}>
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>Thời điểm</th>
                <th className={`${erp.th} text-left`}>Thao tác</th>
                <th className={`${erp.th} text-left`}>Người thực hiện</th>
                <th className={`${erp.th} text-left`}>Lý do</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={logs} render={(l: ClosingLog, i) => (
                <tr key={i} className={erp.tr}>
                  <td className={`${erp.td} whitespace-nowrap`}>{fmtDateTime(l.at)}</td>
                  <td className={erp.td}>
                    <Tag cls={l.action === 'Chốt công' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-amber-50 text-amber-800 border-amber-300'}>{l.action}</Tag>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`}>{l.by}</td>
                  <td className={`${erp.td} text-slate-600`}>{l.reason || <span className="text-slate-300">—</span>}</td>
                </tr>
              )} />
              {!logs.length && (
                <tr>
                  <td colSpan={4} className={`${erp.td} py-6 text-center text-slate-400`}>
                    Tháng {fmtMonth(month)} chưa chốt công lần nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </AttModal>
      )}
    </ErpPage>
  );
};
