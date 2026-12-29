/**
 * Tab "Công phát sinh sau khoá" của màn Timesheet V3 — khung Erp như Công nợ phải thu.
 *  Khoản của tháng công đang xem được duyệt / từ chối / huỷ sau khi người đó đã bị khoá công (mốc theo từng người), đến hết hạn khoá log task (24h ngày cuối tháng sau).
 *  Công chênh tự trả vào lương tháng sau, không cần HCNS đánh dấu (người dùng chốt 25/12/2026). Màn chỉ xem.
 *  Phạm vi: trưởng khối khối mình, HCNS toàn công ty; nhân viên, PM không có tab này (27/12/2026).
 *  Phép duyệt sau khoá: cột "Phép chuyển tháng sau" (đã nằm trong cột "Công chuyển tháng sau" = công chênh, đổi tên theo anh Nam 28/12/2026).
 *  Onsite chuyển tháng sau: lấy đúng luật Báo cáo Onsite (đơn duyệt sau mốc Chốt kỳ ⇒ kỳ đầu tiên chưa chốt, gồm truy thu); người chỉ có onsite chuyển cũng có dòng (người dùng chốt 25/12/2026).
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileClock, FlaskConical, RotateCcw, Search, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Btn, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { PagedRows } from './erp/Paging';
import { MonthPickerButton } from './erp/MonthPicker';
import { useOnsite } from '../onsite/OnsiteContext';
import { CarriedDay, EMPLOYEES, carriedOut, closingIdOf, evalClosing } from '../onsite/onsiteData';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { dmy, monthRange, todayIso } from './timesheetV3/tsV3Data';
import {
  ACTION_LABEL, ChangeAction, CURRENT_HR, LATE_EMPLOYEES, LateSummary, ProcStatus, STATUS_LABEL,
  addLateChange, buildReport, changeCong, changeCongAfter, changeCongBefore, fmtDate, fmtDateTime, fmtMonth,
  addMonths, resetClosingDemo, standardDays, useClosing, weekLabel,
} from '../business/attendanceClosingStore';

export type Flash = (msg: string, kind?: 'ok' | 'error') => void;

const num = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
const signed = (x: number) => (x > 0 ? `+${num(x)}` : num(x));
const tone = (x: number) => (x > 0 ? 'text-emerald-700' : x < 0 ? 'text-rose-700' : 'text-slate-400');
/** Giờ của timesheet trước → sau thao tác (chỉ để đối chiếu, số chính là ngày công). */
const hoursText = (c: { days: { before: number; after: number }[] }) => `${num(c.days.reduce((s, d) => s + d.before, 0))} → ${num(c.days.reduce((s, d) => s + d.after, 0))} giờ`;
export const PROC_CLS: Record<ProcStatus, string> = {
  wait: 'bg-amber-50 text-amber-800 border-amber-300',
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-300',
};

/** Popup dùng chung — cùng kiểu popup màn Công nợ phải thu. */
export const AttModal: React.FC<{ title: string; icon: React.ElementType; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string }> = ({ title, icon: Icon, onClose, children, footer, width = 'max-w-lg' }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-[4px] shadow-xl w-full ${width} border border-slate-300`} onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px]">
        <h3 className="text-[13px] font-bold flex items-center gap-2">
          <Icon size={14} /> {title}
        </h3>
        <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 space-y-3 text-[12.5px]">{children}</div>
      <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px]">{footer}</div>
    </div>
  </div>
);

/** Ô tháng MM/YYYY + nút lịch chọn tháng. */
export const MonthField: React.FC<{ value: string; onChange: (m: string) => void; testId?: string }> = ({ value, onChange, testId }) => (
  <span className="inline-flex items-center gap-1" data-testid={testId}>
    <span className={`${erp.input} h-7 w-[84px] inline-flex items-center justify-center font-semibold`}>{fmtMonth(value)}</span>
    <MonthPickerButton value={value} onChange={onChange} />
  </span>
);

type OnsiteData = Pick<ReturnType<typeof useOnsite>, 'records' | 'closings'>;
const carriedOf = (o: OnsiteData, month: string): CarriedDay[] => carriedOut(o.records, o.closings, Number(month.slice(0, 4)), Number(month.slice(5, 7)));
/** Các dòng của tab: khoản công phát sinh + onsite chuyển kỳ sau (người chỉ có onsite chuyển cũng có dòng). */
export const lateRows = (st: ReturnType<typeof useClosing>, o: OnsiteData, month: string): LateSummary[] => {
  const carried = carriedOf(o, month);
  const rows = buildReport(st, month).map((r) => {
    const e = EMPLOYEES.find((x) => x.code === r.empId);
    return e ? { ...r, onsiteNext: carried.filter((d) => d.employeeId === e.id).reduce((a, d) => a + d.unit, 0) } : r;
  });
  const extra = EMPLOYEES.filter((e) => !rows.some((r) => r.empId === e.code)).flatMap((e): LateSummary[] => {
    const ds = carried.filter((d) => d.employeeId === e.id);
    if (!ds.length) return [];
    return [{
      empId: e.code, fullName: e.name.toUpperCase(), division: e.dept, month, changes: [], hoursUp: 0, hoursDown: 0, hours: 0, congUp: 0, congDown: 0,
      congChot: st.congChot[`${e.code}|${month}`] ?? standardDays(month), phepChot: 0, phepNext: 0, onsiteNext: ds.reduce((a, d) => a + d.unit, 0), onsiteChot: 0,
      congRaw: 0, cong: 0, capped: false, status: ds.every((d) => d.done) ? 'paid' : 'wait',
    }];
  });
  return [...rows, ...extra];
};

export const AttendanceLateReport: React.FC<{ month: string; onMonthChange: (m: string) => void; flash: Flash; scope: { code?: string; division?: string } }> = ({ month, onMonthChange, flash, scope }) => {
  const st = useClosing();
  const onsite = useOnsite();
  const closing = st.closings[month];
  const all = useMemo(() => lateRows(st, onsite, month).filter((r) => (!scope.code || r.empId === scope.code) && (!scope.division || r.division === scope.division)), [st, onsite.records, onsite.closings, month, scope.code, scope.division]);
  const next = addMonths(month, 1);
  const logEnd = monthRange(`${next}-01`).end; // khoá log task tháng M: 24h ngày cuối tháng M+1
  const canSim = !scope.code && !scope.division;

  // Onsite: lấy số ĐANG chốt ở Báo cáo Onsite ⇒ bên đó mở ra chốt lại thì số ở đây đổi theo
  const onsiteOf = (r: LateSummary): { days: number; open: boolean } => {
    const e = EMPLOYEES.find((x) => x.code === r.empId);
    if (!e) return { days: r.onsiteChot, open: false };
    const [y, m] = month.split('-').map(Number);
    const id = closingIdOf(y, m);
    const line = onsite.closings.find((c) => c.id === id)?.saved?.find((l) => l.employeeId === e.id);
    return {
      days: line ? line.unitsLT30 + line.unitsGE30 : 0,
      open: onsite.records.some((x) => x.employeeId === e.id && !x.closingId && (x.heldClosingId === id || evalClosing(x, onsite.closings, y, m).ok)),
    };
  };

  const carried = useMemo(() => carriedOf(onsite, month), [onsite.records, onsite.closings, month]);
  const carriedBy = (r: LateSummary) => carried.filter((d) => EMPLOYEES.find((e) => e.code === r.empId)?.id === d.employeeId);
  const onsiteTarget = (r: LateSummary) => carriedBy(r).map((d) => d.target).sort().slice(-1)[0];

  const [q, setQ] = useState('');
  const [fDiv, setFDiv] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const [sim, setSim] = useState(false);

  const needle = q.trim().toLowerCase();
  const base = useMemo(
    () =>
      all
        .filter((r) => !needle || r.fullName.toLowerCase().includes(needle) || r.empId.toLowerCase().includes(needle))
        .filter((r) => !fDiv || r.division === fDiv)
        .filter((r) => !fStatus || r.status === fStatus)
        .sort((a, b) => a.empId.localeCompare(b.empId)),
    [all, needle, fDiv, fStatus],
  );
  const getters = useMemo(
    () => ({
      division: (r: LateSummary) => r.division,
      status: (r: LateSummary) => STATUS_LABEL[r.status],
    }),
    [],
  );
  const LABEL: Record<string, string> = { division: 'Division', status: 'Trạng thái' };
  const colF = useColumnFilters<LateSummary>(base, getters);
  const rows = colF.rows;

  const sum = (xs: LateSummary[], f: (r: LateSummary) => number) => xs.reduce((s, r) => s + f(r), 0);
  const waiting = all.filter((r) => r.status === 'wait');
  const payMonth = (r: LateSummary) => (r.changes.length ? next : onsiteTarget(r) || next);
  const congAll = sum(all, (r) => r.cong);
  const divOpts = [...new Set(all.map((r) => r.division))].sort();

  const exportXlsx = () => {
    if (!rows.length) return flash(`Không có công phát sinh sau khoá của tháng ${fmtMonth(month)}.`, 'error');
    const head = ['Mã NV', 'Họ tên', 'Division', 'Công tăng', 'Công giảm', 'Công đã chốt', 'Phép đã chốt', 'Onsite đã chốt', 'Phép chuyển tháng sau', 'Onsite chuyển tháng sau', 'Công chuyển tháng sau', 'Công sau điều chỉnh', 'Trạng thái'];
    const body = rows.map((r) => [r.empId, r.fullName, r.division, r.congUp, r.congDown, r.congChot, r.phepChot, onsiteOf(r).days, r.phepNext, r.onsiteNext, r.cong, r.congChot + r.cong, `${STATUS_LABEL[r.status]} vào lương ${fmtMonth(payMonth(r))}`]);
    const ws1 = XLSX.utils.aoa_to_sheet([head, ...body, ['TỔNG', '', '', sum(rows, (r) => r.congUp), sum(rows, (r) => r.congDown), '', sum(rows, (r) => r.phepChot), sum(rows, (r) => onsiteOf(r).days), sum(rows, (r) => r.phepNext), sum(rows, (r) => r.onsiteNext), sum(rows, (r) => r.cong), '', '']]);
    ws1['!cols'] = [10, 24, 18, 10, 10, 12, 12, 14, 20, 22, 20, 16, 28].map((w) => ({ wch: w }));
    const head2 = ['Mã NV', 'Họ tên', 'Tuần', 'Dự án', 'PM', 'Hành động', 'Người thao tác', 'Thời điểm', 'Ngày tính', 'Công trước', 'Công sau', 'Công chênh', 'Giờ quy đổi (trước → sau)', 'Ghi chú'];
    const body2 = rows.flatMap((r) =>
      r.changes.map((c) => [r.empId, r.fullName, weekLabel(c.weekFrom), c.project, c.pm, ACTION_LABEL[c.action], c.actor, fmtDateTime(c.at), c.days.map((d) => fmtDate(d.date).slice(0, 5)).join(', '), changeCongBefore(c), changeCongAfter(c), changeCong(c), hoursText(c), c.note ?? '']),
    );
    const ws2 = XLSX.utils.aoa_to_sheet([head2, ...body2]);
    ws2['!cols'] = [10, 24, 14, 14, 18, 22, 24, 18, 30, 10, 10, 10, 22, 50].map((w) => ({ wch: w }));
    const ws3 = XLSX.utils.aoa_to_sheet([
      ['Mã NV', 'Họ tên', 'Ngày onsite', 'Đơn onsite', 'Loại', 'Duyệt lúc', 'Ngày công', 'Chuyển vào kỳ', 'Trạng thái'],
      ...rows.flatMap((r) => carriedBy(r).map((d) => [r.empId, r.fullName, fmtDate(d.date), d.codes, d.claw ? 'Truy thu' : 'Bổ sung', fmtDateTime(d.approvedAt), d.unit, fmtMonth(d.target), d.done ? 'Đã chốt' : 'Chưa chốt'])),
    ]);
    ws3['!cols'] = [10, 24, 12, 24, 10, 18, 10, 14, 12].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, 'Tổng hợp');
    XLSX.utils.book_append_sheet(wb, ws2, 'Chi tiết');
    XLSX.utils.book_append_sheet(wb, ws3, 'Onsite chuyển tháng sau');
    XLSX.writeFile(wb, `Cong-phat-sinh-sau-khoa_thang-${month}.xlsx`);
    flash(`Đã xuất ${rows.length} nhân sự ra Excel`);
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="late-period">
        <span className="text-slate-600">Tháng công</span>
        <MonthField value={month} onChange={onMonthChange} />
        <span className="text-slate-500">
          {closing ? (
            <>
              {closing.total && closing.locked! < closing.total ? `Đã khoá công ${closing.locked}/${closing.total} nhân viên, gần nhất lúc` : 'Đã khoá công, gần nhất lúc'} <b className="text-slate-700">{fmtDateTime(closing.closedAt)}</b> bởi {closing.closedBy} · Khoá log task: 24h {dmy(logEnd)}{todayIso() > logEnd ? ', tháng này đã đóng hẳn' : ''}
            </>
          ) : (
            <span className="text-amber-700">Chưa khoá công của ai — chưa có khoản phát sinh sau khoá.</span>
          )}
        </span>
        <span className="ml-auto text-slate-500">Công chuẩn tháng {fmtMonth(month)}: {standardDays(month)} công</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5" data-testid="late-kpis">
        <KpiBox label="Nhân sự có phát sinh" value={all.length} valueText={`${all.length}`} badge={`${sum(all, (r) => r.changes.length)} khoản`} sub={`Công tháng ${fmtMonth(month)}`} />
        <KpiBox label="Công duyệt thêm" value={<span className="text-emerald-700">{signed(sum(all, (r) => r.congUp))}</span>} tone="good" badge="ngày công" sub="Duyệt mới / mở khoá rồi duyệt / duyệt cưỡng chế" />
        <KpiBox label="Công bị trừ" value={<span className={sum(all, (r) => r.congDown) ? 'text-rose-700' : ''}>{signed(sum(all, (r) => r.congDown))}</span>} tone={sum(all, (r) => r.congDown) ? 'bad' : 'good'} badge="ngày công" sub="Từ chối dòng đã duyệt / duyệt lại ít giờ hơn" />
        <KpiBox label="Tổng công chênh" value={<span className={tone(congAll)}>{signed(congAll)}</span>} badge="ngày công" sub={sum(all, (r) => r.congUp + r.congDown) !== congAll ? 'Đã chặn ở công chuẩn tháng' : `Vào lương ${fmtMonth(next)}`} />
        <KpiBox
          label={`Chờ trả vào lương ${fmtMonth(next)}`}
          value={waiting.length}
          valueText={`${waiting.length}`}
          badge="nhân sự"
          sub={`${all.length - waiting.length} nhân sự đã trả · bấm để lọc`}
          onClick={() => setFStatus((v) => (v === 'wait' ? '' : 'wait'))}
          active={fStatus === 'wait'}
        />
      </div>

      <Panel
        title={`Công phát sinh sau khoá — tháng ${fmtMonth(month)}`}
        icon={FileClock}
        noPad
        actions={
          <>
            {canSim && <Btn icon={FlaskConical} className="h-7 !text-violet-700" title="Chỉ có trong prototype" onClick={() => setSim(true)} data-testid="late-sim">
              Giả lập duyệt sau khoá
            </Btn>}
            <Btn icon={Download} className="h-7" onClick={exportXlsx} data-testid="late-export">
              Xuất Excel
            </Btn>
          </>
        }
        footer={`Đơn vị: ngày công · Quy đổi theo công thức bảng công: công = giờ / 8, mỗi ngày tối đa 8 giờ (gồm giờ dự án khác, nghỉ phép, lễ đã tính trong ngày), làm T7, CN không tính công, tổng công tháng không vượt công chuẩn · Chỉ tính ngày thuộc tháng đã khoá công (ngày thuộc tháng chưa khoá vào thẳng bảng công tháng đó) · Công chuyển tháng sau (công chênh) = công tăng + công giảm sau khi chặn công chuẩn, tự trả vào lương tháng sau khi công tháng sau được khoá; âm thì trừ · Phép đã chốt: ngày phép duyệt trước khi khoá công, đã nằm trong Công đã chốt · Onsite đã chốt: tự chốt khi khoá công; Báo cáo Onsite mở ra chốt lại thì số đổi theo · Phép chuyển tháng sau: phép duyệt sau khi khoá công (đơn bị huỷ thì trừ), đã nằm trong Công chuyển tháng sau · Onsite chuyển tháng sau: đơn duyệt sau mốc Chốt kỳ ở Báo cáo Onsite, tính bổ sung vào kỳ đầu tiên chưa chốt; phép duyệt muộn làm giảm ngày onsite đã chốt thì trừ · Hai số onsite không cộng vào công · Sau hạn khoá log task thì không log, không duyệt, không trả bù nữa. Bấm ▸ để xem từng timesheet.`}
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <span className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã / tên nhân viên…" className={`${erp.input} h-7 w-60 pl-7`} />
          </span>
          <span className="flex items-center gap-1.5 text-slate-600">
            Division
            <SearchSelect value={fDiv} onChange={setFDiv} options={divOpts.map((d) => ({ value: d, label: d }))} allLabel="Tất cả" placeholder="Tìm division…" className="w-44" menuWidth={220} testId="late-f-div" />
          </span>
          <span className="flex items-center gap-1.5 text-slate-600">
            Trạng thái
            <SearchSelect value={fStatus} onChange={setFStatus} options={(Object.keys(STATUS_LABEL) as ProcStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} allLabel="Tất cả" className="w-48" menuWidth={240} testId="late-f-status" />
          </span>
          {(fDiv || fStatus || q) && (
            <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setFDiv(''), setFStatus(''), setQ(''))}>
              Bỏ lọc
            </button>
          )}
          <span className="ml-auto text-slate-500">{rows.length} nhân sự</span>
        </div>
        {colF.active.length > 0 && (
          <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />
        )}
        <div className="overflow-auto max-h-[calc(100vh-360px)]">
          <table className={erp.table} data-testid="late-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${th} w-7`} />
                <th className={`${th} text-left`}>Mã NV</th>
                <th className={`${th} text-left`}>Tên nhân viên</th>
                {thF('Division', 'division', 'text-left')}
                <th className={`${th} text-right`}>Công tăng</th>
                <th className={`${th} text-right`}>Công giảm</th>
                <th className={`${th} text-right`}>Công đã chốt</th>
                <th className={`${th} text-right`} title="Số ngày phép có lương đã duyệt trước khi khoá công, đã nằm trong Công đã chốt">Phép đã chốt</th>
                <th className={`${th} text-right`} title="Số ngày onsite đang chốt ở Báo cáo Onsite; bên đó chốt lại thì số này đổi theo; không cộng vào công">Onsite đã chốt</th>
                <th className={`${th} text-right`} title="Số ngày phép có lương được duyệt sau khi khoá công, chuyển sang tính lương tháng sau. Đã nằm trong Công chuyển tháng sau">Phép chuyển<br />tháng sau</th>
                <th className={`${th} text-right`} title="Số ngày onsite duyệt sau mốc Chốt kỳ ở Báo cáo Onsite, tính bổ sung vào kỳ sau. Không cộng vào công">Onsite chuyển<br />tháng sau</th>
                <th className={`${th} text-right`} title="Công tăng + công giảm sau khi chặn công chuẩn, trả vào lương tháng sau">Công chuyển<br />tháng sau</th>
                <th className={`${th} text-right`}>Công sau điều chỉnh</th>
                {thF('Trạng thái', 'status', 'text-left')}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r: LateSummary) => {
                const isOpen = open.includes(r.empId);
                return (
                  <React.Fragment key={r.empId}>
                    <tr className={`${erp.tr}`} data-testid={`late-row-${r.empId}`}>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.empId) : [...open, r.empId])} className="text-[#1f5fa8] hover:text-[#184c88]" title="Xem từng khoản" data-testid={`late-expand-${r.empId}`}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.empId}</td>
                      <td className={`${erp.td} font-semibold whitespace-nowrap`}>{r.fullName}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.division}</td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.congUp)}`}>{r.congUp ? signed(r.congUp) : '—'}</td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.congDown)}`}>{r.congDown ? signed(r.congDown) : '—'}</td>
                      <td className={`${erp.td} ${erp.num}`}>{num(r.congChot)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{r.phepChot ? num(r.phepChot) : '—'}</td>
                      <td className={`${erp.td} ${erp.num}`}>{onsiteOf(r).days ? num(onsiteOf(r).days) : '—'}
                        {onsiteOf(r).open && <span className="block text-[10.5px] text-amber-700" title="Có đơn onsite đã duyệt chưa chốt. HCNS vào Báo cáo Onsite để chốt lại">còn đơn chưa chốt</span>}
                      </td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.phepNext)}`}>{r.phepNext ? signed(r.phepNext) : '—'}</td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.onsiteNext)}`}>{r.onsiteNext ? signed(r.onsiteNext) : '—'}
                        {!!onsiteTarget(r) && onsiteTarget(r) !== payMonth(r) && <span className="block text-[10.5px] text-slate-500">kỳ {fmtMonth(onsiteTarget(r))}</span>}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-bold ${tone(r.cong)}`}>
                        {r.cong ? signed(r.cong) : '—'}
                        {r.capped && (
                          <span className="block text-[10.5px] font-normal text-amber-700" title={`Các khoản cộng ${signed(r.congRaw)} công nhưng tổng công tháng không vượt công chuẩn ${standardDays(r.month)}`}>
                            đã chặn ở công chuẩn
                          </span>
                        )}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{num(r.congChot + r.cong)}</td>
                      <td className={erp.td}>
                        <Tag cls={PROC_CLS[r.status]}>{STATUS_LABEL[r.status]} vào lương {fmtMonth(payMonth(r))}</Tag>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={14} className="border border-slate-200 border-x-0 bg-[#f4f7fb] px-4 py-2.5">
                          {r.changes.length > 0 && <table className={`${erp.table} bg-white`}>
                            <thead>
                              <tr>
                                {['Tuần', 'Dự án', 'PM', 'Hành động', 'Người thao tác', 'Thời điểm', 'Ngày tính'].map((h) => (
                                  <th key={h} className={`${erp.th} !bg-[#f3f6fa] !text-slate-600 text-left`}>{h}</th>
                                ))}
                                {['Công trước', 'Công sau', 'Công chênh', 'Giờ quy đổi'].map((h) => (
                                  <th key={h} className={`${erp.th} !bg-[#f3f6fa] !text-slate-600 text-right`} title={h === 'Giờ quy đổi' ? 'Giờ timesheet trước → sau thao tác; công = giờ / 8, mỗi ngày tối đa 8 giờ gồm giờ khác đã tính' : undefined}>{h}</th>
                                ))}
                                <th className={`${erp.th} !bg-[#f3f6fa] !text-slate-600 text-left`}>Ghi chú</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.changes.map((c) => (
                                <tr key={c.id} className="hover:bg-[#eaf2fc]">
                                  <td className={`${erp.td} whitespace-nowrap`}>{weekLabel(c.weekFrom)}</td>
                                  <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{c.project}</td>
                                  <td className={`${erp.td} whitespace-nowrap`}>{c.pm}</td>
                                  <td className={`${erp.td} whitespace-nowrap`}>{ACTION_LABEL[c.action]}</td>
                                  <td className={`${erp.td} whitespace-nowrap`}>{c.actor}</td>
                                  <td className={`${erp.td} whitespace-nowrap`}>{fmtDateTime(c.at)}</td>
                                  <td className={erp.td}>{c.days.map((d) => fmtDate(d.date).slice(0, 5)).join(', ')}</td>
                                  <td className={`${erp.td} ${erp.num}`}>{num(changeCongBefore(c))}</td>
                                  <td className={`${erp.td} ${erp.num}`}>{num(changeCongAfter(c))}</td>
                                  <td className={`${erp.td} ${erp.num} font-semibold ${tone(changeCong(c))}`}>{signed(changeCong(c))}</td>
                                  <td className={`${erp.td} ${erp.num} text-slate-500`}>{hoursText(c)}</td>
                                  <td className={`${erp.td} min-w-[220px] text-slate-600`}>{c.note ?? ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>}
                          {carriedBy(r).length > 0 && (
                            <table className={`${erp.table} bg-white ${r.changes.length ? 'mt-2' : ''}`} data-testid={`late-onsite-${r.empId}`}>
                              <thead>
                                <tr>
                                  {['Ngày onsite', 'Đơn onsite', 'Loại', 'Duyệt lúc', 'Ngày công', 'Chuyển vào kỳ', 'Trạng thái'].map((h) => (
                                    <th key={h} className={`${erp.th} !bg-[#f3f6fa] !text-slate-600 ${h === 'Ngày công' ? 'text-right' : 'text-left'}`}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {carriedBy(r).map((d) => (
                                  <tr key={`${d.date}|${d.claw}|${d.target}`} className="hover:bg-[#eaf2fc]">
                                    <td className={erp.td}>{fmtDate(d.date)}</td>
                                    <td className={`${erp.td} ${erp.code}`}>{d.codes}</td>
                                    <td className={erp.td}>{d.claw ? 'Truy thu do phép duyệt muộn' : 'Bổ sung'}</td>
                                    <td className={erp.td}>{fmtDateTime(d.approvedAt)}</td>
                                    <td className={`${erp.td} ${erp.num} ${tone(d.unit)}`}>{signed(d.unit)}</td>
                                    <td className={erp.td}>{fmtMonth(d.target)}</td>
                                    <td className={erp.td}>{d.done ? 'Đã chốt ở Báo cáo Onsite' : 'Chưa chốt ở Báo cáo Onsite'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={14} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    {all.length ? 'Không có nhân sự nào phù hợp.' : `Không có công phát sinh sau khoá của tháng ${fmtMonth(month)}.`}
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0">
                <tr className={erp.totalRow}>
                  <td colSpan={4} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} nhân sự)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.congUp))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.congDown))}</td>
                  <td className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{num(sum(rows, (r) => r.phepChot))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{num(sum(rows, (r) => onsiteOf(r).days))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.phepNext))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.onsiteNext))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.cong))}</td>
                  <td colSpan={2} className={`${erp.td} border-r-0`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      {sim && <SimulateModal month={month} closed={!!closing} onClose={() => setSim(false)} flash={flash} />}
    </>
  );
};

// ---------------- Giả lập (chỉ prototype) ----------------
const SimulateModal: React.FC<{ month: string; closed: boolean; onClose: () => void; flash: Flash }> = ({ month, closed, onClose, flash }) => {
  const [empId, setEmpId] = useState(LATE_EMPLOYEES[0].empId);
  const [date, setDate] = useState(`${month}-20`);
  const [action, setAction] = useState<ChangeAction>('APPROVE');
  const [project, setProject] = useState('IMIS-2026');
  const [before, setBefore] = useState('0');
  const [after, setAfter] = useState('8');
  const [other, setOther] = useState('0');
  const h = (s: string) => Math.max(0, Math.min(24, Number(s.replace(',', '.')) || 0));

  const submit = () => {
    if (!closed) return flash(`Tháng ${fmtMonth(month)} chưa khoá công của ai — thay đổi đi thẳng vào bảng công, không vào báo cáo.`, 'error');
    if (!date.startsWith(month)) return flash(`Ngày làm việc phải thuộc tháng ${fmtMonth(month)}.`, 'error');
    if (h(before) === h(after)) return flash('Giờ trước và giờ sau bằng nhau — không có chênh lệch.', 'error');
    const d = new Date(date);
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const weekFrom = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
    const byHr = action === 'FORCE_APPROVE' || action === 'UNLOCK_APPROVE' || action === 'STAFF_LOG';
    addLateChange({ empId, weekFrom, project: action === 'LEAVE_APPROVE' ? 'Nghỉ phép' : project, pm: action === 'STAFF_LOG' ? '—' : 'PHẠM TIẾN ĐẠT', actor: byHr ? CURRENT_HR : 'PHẠM TIẾN ĐẠT', action, days: [{ date, before: h(before), after: h(after), other: h(other) }] });
    flash('Đã ghi nhận thay đổi sau khoá vào báo cáo');
    onClose();
  };
  return (
    <AttModal
      title="Giả lập PM / HCNS thao tác sau khoá"
      icon={FlaskConical}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <Btn icon={RotateCcw} className="mr-auto" onClick={() => (resetClosingDemo(), flash('Đã khôi phục dữ liệu mẫu'), onClose())}>
            Khôi phục dữ liệu mẫu
          </Btn>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={submit} data-testid="sim-save">
            Ghi nhận
          </Btn>
        </>
      }
    >
      <div className="px-3 py-2 rounded-[3px] border border-violet-200 bg-violet-50 text-[11.5px] text-violet-900">
        Chỉ có trong prototype — mô phỏng một lần PM / HCNS thao tác timesheet sau khi tháng {fmtMonth(month)} đã khoá công.
      </div>
      <div className="space-y-2">
        <FormRow label="Nhân viên" required>
          <select value={empId} onChange={(e) => setEmpId(e.target.value)} className={erp.inputFull}>
            {LATE_EMPLOYEES.map((e) => (
              <option key={e.empId} value={e.empId}>
                {e.empId} — {e.fullName}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Hành động" required>
          <select value={action} onChange={(e) => setAction(e.target.value as ChangeAction)} className={erp.inputFull}>
            {(Object.keys(ACTION_LABEL) as ChangeAction[]).map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a]}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Dự án" required>
          <input value={project} onChange={(e) => setProject(e.target.value)} className={erp.inputFull} />
        </FormRow>
        <FormRow label="Ngày làm việc" required hint={`Thuộc tháng ${fmtMonth(month)}`}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} />
        </FormRow>
        <FormRow label="Giờ khác đã tính trong ngày" hint="Giờ dự án khác, nghỉ phép, lễ của ngày đó">
          <input value={other} onChange={(e) => setOther(e.target.value)} className={`${erp.inputFull} text-right`} />
        </FormRow>
        <FormRow label="Giờ trước thao tác" required>
          <input value={before} onChange={(e) => setBefore(e.target.value)} className={`${erp.inputFull} text-right`} />
        </FormRow>
        <FormRow label="Giờ sau thao tác" required hint="Duyệt mới: trước 0, sau 8 · Từ chối dòng đã duyệt: trước 8, sau 0">
          <input value={after} onChange={(e) => setAfter(e.target.value)} className={`${erp.inputFull} text-right`} />
        </FormRow>
        {(() => {
          const d = { days: [{ date, before: h(before), after: h(after), other: h(other) }] };
          const c = changeCong(d as never);
          return (
            <FormRow label="Quy ra ngày công">
              <span className="block pt-1.5 text-[12px]">
                Trước <b>{num(changeCongBefore(d as never))}</b> · sau <b>{num(changeCongAfter(d as never))}</b> · chênh <b className={tone(c)}>{signed(c)}</b> công
              </span>
            </FormRow>
          );
        })()}
      </div>
    </AttModal>
  );
};
