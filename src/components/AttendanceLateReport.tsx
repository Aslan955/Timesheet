/**
 * Tab "Công phát sinh sau chốt" của màn Tổng hợp công (brainstorm chot-cong-thang, 11/12/2026) — khung Erp như Công nợ phải thu.
 *  Kỳ nhận T = khoản của tháng phát sinh T − 1 được duyệt / từ chối / duyệt lại sau mốc chốt công tháng đó.
 *  Tầng 1: nhân sự × tháng phát sinh (giờ ±, công ±, trạng thái xử lý). Tầng 2: từng timesheet.
 *  HCNS nhập tay vào lương (truy lĩnh / truy thu) rồi tích "Đã xử lý".
 */
import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Download, FileClock, FlaskConical, RotateCcw, Search, Undo2, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Btn, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { PagedRows } from './erp/Paging';
import { MonthPickerButton } from './erp/MonthPicker';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import {
  ACTION_LABEL, ChangeAction, CURRENT_HR, LATE_EMPLOYEES, LateSummary, ProcStatus, STATUS_LABEL,
  addLateChange, addMonths, buildReport, changeCong, changeCongAfter, changeCongBefore, fmtDate, fmtDateTime, fmtMonth,
  markProcessed, resetClosingDemo, standardDays, useClosing, weekLabel,
} from '../business/attendanceClosingStore';

export type Flash = (msg: string, kind?: 'ok' | 'error') => void;

const num = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
const signed = (x: number) => (x > 0 ? `+${num(x)}` : num(x));
const tone = (x: number) => (x > 0 ? 'text-emerald-700' : x < 0 ? 'text-rose-700' : 'text-slate-400');
/** Giờ của timesheet trước → sau thao tác (chỉ để đối chiếu, số chính là ngày công). */
const hoursText = (c: { days: { before: number; after: number }[] }) => `${num(c.days.reduce((s, d) => s + d.before, 0))} → ${num(c.days.reduce((s, d) => s + d.after, 0))} giờ`;
export const PROC_CLS: Record<ProcStatus, string> = {
  todo: 'bg-rose-50 text-rose-700 border-rose-300',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  changed: 'bg-amber-50 text-amber-800 border-amber-300',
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

export const AttendanceLateReport: React.FC<{ period: string; onPeriodChange: (m: string) => void; flash: Flash }> = ({ period, onPeriodChange, flash }) => {
  const st = useClosing();
  const month = addMonths(period, -1);
  const closing = st.closings[month];
  const all = useMemo(() => buildReport(st, period), [st, period]);

  const [q, setQ] = useState('');
  const [fDiv, setFDiv] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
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
      month: (r: LateSummary) => fmtMonth(r.month),
      action: (r: LateSummary) => r.changes.map((c) => ACTION_LABEL[c.action]),
      status: (r: LateSummary) => STATUS_LABEL[r.status],
    }),
    [],
  );
  const LABEL: Record<string, string> = { division: 'Division', month: 'Tháng phát sinh', action: 'Hành động', status: 'Trạng thái' };
  const colF = useColumnFilters<LateSummary>(base, getters);
  const rows = colF.rows;

  const sum = (xs: LateSummary[], f: (r: LateSummary) => number) => xs.reduce((s, r) => s + f(r), 0);
  const todo = all.filter((r) => r.status !== 'done');
  const changed = all.filter((r) => r.status === 'changed').length;
  const congAll = sum(all, (r) => r.cong);
  const divOpts = [...new Set(all.map((r) => r.division))].sort();

  const toggleProcessed = (done: boolean) => {
    const pick = rows.filter((r) => sel.includes(r.empId));
    if (!pick.length) return flash('Vui lòng chọn ít nhất một nhân sự.', 'error');
    markProcessed(pick.map((r) => ({ empId: r.empId, month, hours: r.hours, cong: r.cong })), done);
    setSel([]);
    flash(done ? `Đã đánh dấu đã xử lý ${pick.length} nhân sự` : `Đã bỏ đánh dấu ${pick.length} nhân sự`);
  };

  const exportXlsx = () => {
    if (!rows.length) return flash(`Không có công phát sinh sau chốt cho kỳ ${fmtMonth(period)}.`, 'error');
    const head = ['Mã NV', 'Họ tên', 'Division', 'Tháng phát sinh', 'Số timesheet', 'Công tăng', 'Công giảm', 'Công đã chốt', 'Công chênh', 'Công sau điều chỉnh', 'Trạng thái', 'Người xử lý', 'Ngày xử lý'];
    const body = rows.map((r) => [r.empId, r.fullName, r.division, fmtMonth(r.month), r.changes.length, r.congUp, r.congDown, r.congChot, r.cong, r.congChot + r.cong, STATUS_LABEL[r.status], r.processed?.by ?? '', r.processed ? fmtDateTime(r.processed.at) : '']);
    const ws1 = XLSX.utils.aoa_to_sheet([head, ...body, ['TỔNG', '', '', '', sum(rows, (r) => r.changes.length), sum(rows, (r) => r.congUp), sum(rows, (r) => r.congDown), '', sum(rows, (r) => r.cong), '', '', '', '']]);
    ws1['!cols'] = [10, 24, 18, 12, 10, 10, 10, 12, 10, 16, 22, 24, 18].map((w) => ({ wch: w }));
    const head2 = ['Mã NV', 'Họ tên', 'Tuần', 'Dự án', 'PM', 'Hành động', 'Người thao tác', 'Thời điểm', 'Ngày tính', 'Công trước', 'Công sau', 'Công chênh', 'Giờ quy đổi (trước → sau)', 'Ghi chú'];
    const body2 = rows.flatMap((r) =>
      r.changes.map((c) => [r.empId, r.fullName, weekLabel(c.weekFrom), c.project, c.pm, ACTION_LABEL[c.action], c.actor, fmtDateTime(c.at), c.days.map((d) => fmtDate(d.date).slice(0, 5)).join(', '), changeCongBefore(c), changeCongAfter(c), changeCong(c), hoursText(c), c.note ?? '']),
    );
    const ws2 = XLSX.utils.aoa_to_sheet([head2, ...body2]);
    ws2['!cols'] = [10, 24, 14, 14, 18, 22, 24, 18, 30, 10, 10, 10, 22, 50].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, 'Tổng hợp');
    XLSX.utils.book_append_sheet(wb, ws2, 'Chi tiết');
    XLSX.writeFile(wb, `Cong-phat-sinh-sau-chot_ky-${period}.xlsx`);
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
  const allSel = rows.length > 0 && rows.every((r) => sel.includes(r.empId));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="late-period">
        <span className="text-slate-600">Kỳ nhận (tính lương)</span>
        <MonthField value={period} onChange={onPeriodChange} />
        <span className="text-slate-500">
          Công <b className="text-slate-700">tháng {fmtMonth(month)}</b>{' '}
          {closing ? (
            <>
              đã chốt lúc <b className="text-slate-700">{fmtDateTime(closing.closedAt)}</b> bởi {closing.closedBy} — timesheet duyệt / từ chối sau mốc này được đưa vào kỳ {fmtMonth(period)}.
            </>
          ) : (
            <span className="text-amber-700">chưa chốt công — chưa có khoản phát sinh sau chốt.</span>
          )}
        </span>
        <span className="ml-auto text-slate-500">Công chuẩn tháng {fmtMonth(month)}: {standardDays(month)} công</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5" data-testid="late-kpis">
        <KpiBox label="Nhân sự có phát sinh" value={all.length} valueText={`${all.length}`} badge={`${sum(all, (r) => r.changes.length)} timesheet`} sub={`Công tháng ${fmtMonth(month)} · nhận kỳ ${fmtMonth(period)}`} />
        <KpiBox label="Công duyệt thêm" value={<span className="text-emerald-700">{signed(sum(all, (r) => r.congUp))}</span>} tone="good" badge="ngày công" sub="Duyệt mới / mở khoá rồi duyệt / duyệt cưỡng chế" />
        <KpiBox label="Công bị trừ" value={<span className={sum(all, (r) => r.congDown) ? 'text-rose-700' : ''}>{signed(sum(all, (r) => r.congDown))}</span>} tone={sum(all, (r) => r.congDown) ? 'bad' : 'good'} badge="ngày công" sub="Từ chối dòng đã duyệt / duyệt lại ít giờ hơn" />
        <KpiBox label="Công chênh đưa vào lương" value={<span className={tone(congAll)}>{signed(congAll)}</span>} badge="ngày công" sub={sum(all, (r) => r.congUp + r.congDown) !== congAll ? 'Đã chặn ở công chuẩn tháng' : 'Cộng / trừ vào lương kỳ nhận'} />
        <KpiBox
          label="Chưa xử lý"
          value={<span className={todo.length ? 'text-rose-700' : ''}>{todo.length}</span>}
          valueText={`${todo.length}`}
          tone={todo.length ? 'bad' : 'good'}
          badge={`${all.length - todo.length} đã xử lý`}
          sub={todo.length ? (changed ? `${changed} nhân sự có thay đổi sau khi xử lý` : 'Nhập vào lương rồi tích Đã xử lý') : 'Đã xử lý hết'}
          onClick={() => setFStatus((v) => (v === 'todo' ? '' : 'todo'))}
          active={fStatus === 'todo'}
        />
      </div>

      <Panel
        title={`Công phát sinh sau chốt — kỳ nhận ${fmtMonth(period)}`}
        icon={FileClock}
        noPad
        actions={
          <>
            <Btn icon={FlaskConical} className="h-7 !text-violet-700" title="Chỉ có trong prototype" onClick={() => setSim(true)} data-testid="late-sim">
              Giả lập duyệt sau chốt
            </Btn>
            <Btn icon={Download} className="h-7" onClick={exportXlsx} data-testid="late-export">
              Xuất Excel
            </Btn>
          </>
        }
        footer={`Đơn vị: ngày công · Quy đổi theo công thức bảng công: công = giờ / 8, mỗi ngày tối đa 8 giờ (gồm giờ dự án khác, nghỉ phép, lễ đã tính trong ngày), tổng công tháng không vượt công chuẩn · Chỉ tính ngày thuộc tháng đã chốt (ngày thuộc tháng chưa chốt vào thẳng bảng công tháng đó) · Công chênh = công tăng + công giảm sau khi chặn công chuẩn · HCNS nhập công chênh vào lương kỳ ${fmtMonth(period)} (truy lĩnh / truy thu) rồi tích Đã xử lý. Bấm ▸ để xem từng timesheet.`}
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
          <span className="ml-auto flex items-center gap-1.5">
            <Btn variant="success" icon={CheckCircle2} className="h-7 !px-2.5 text-[11.5px]" onClick={() => toggleProcessed(true)} data-testid="late-done">
              Đánh dấu đã xử lý
            </Btn>
            <Btn icon={Undo2} className="h-7 !px-2.5 text-[11.5px]" onClick={() => toggleProcessed(false)}>
              Bỏ đánh dấu
            </Btn>
            <span className="text-slate-500 ml-1.5">
              {rows.length} nhân sự{sel.length > 0 && <> · đã chọn <b className="text-slate-700">{sel.length}</b></>}
            </span>
          </span>
        </div>
        {colF.active.length > 0 && (
          <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />
        )}
        <div className="overflow-auto max-h-[calc(100vh-360px)]">
          <table className={erp.table} data-testid="late-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${th} border-l-0 w-8 text-center`}>
                  <input type="checkbox" checked={allSel} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.empId) : [])} className="accent-[#1f5fa8]" />
                </th>
                <th className={`${th} w-7`} />
                <th className={`${th} text-left`}>Mã NV</th>
                <th className={`${th} text-left`}>Tên nhân viên</th>
                {thF('Division', 'division', 'text-left')}
                {thF('Tháng phát sinh', 'month', 'text-center')}
                {thF('Số timesheet', 'action', 'text-center')}
                <th className={`${th} text-right`}>Công tăng</th>
                <th className={`${th} text-right`}>Công giảm</th>
                <th className={`${th} text-right`}>Công đã chốt</th>
                <th className={`${th} text-right`}>Công chênh</th>
                <th className={`${th} text-right`}>Công sau điều chỉnh</th>
                {thF('Trạng thái', 'status', 'text-left')}
                <th className={`${th} border-r-0 text-left`}>Người / ngày xử lý</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r: LateSummary) => {
                const isOpen = open.includes(r.empId);
                return (
                  <React.Fragment key={r.empId}>
                    <tr className={`${erp.tr} ${sel.includes(r.empId) ? '!bg-[#eaf2fc]' : ''}`} data-testid={`late-row-${r.empId}`}>
                      <td className={`${erp.td} border-l-0 text-center`}>
                        <input type="checkbox" checked={sel.includes(r.empId)} className="accent-[#1f5fa8]" onChange={(e) => setSel(e.target.checked ? [...sel, r.empId] : sel.filter((x) => x !== r.empId))} />
                      </td>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.empId) : [...open, r.empId])} className="text-[#1f5fa8] hover:text-[#184c88]" title="Xem từng timesheet" data-testid={`late-expand-${r.empId}`}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.empId}</td>
                      <td className={`${erp.td} font-semibold whitespace-nowrap`}>{r.fullName}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.division}</td>
                      <td className={`${erp.td} text-center`}>{fmtMonth(r.month)}</td>
                      <td className={`${erp.td} text-center`}>{r.changes.length}</td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.congUp)}`}>{r.congUp ? signed(r.congUp) : '—'}</td>
                      <td className={`${erp.td} ${erp.num} ${tone(r.congDown)}`}>{r.congDown ? signed(r.congDown) : '—'}</td>
                      <td className={`${erp.td} ${erp.num}`}>{num(r.congChot)}</td>
                      <td className={`${erp.td} ${erp.num} font-bold ${tone(r.cong)}`}>
                        {signed(r.cong)}
                        {r.capped && (
                          <span className="block text-[10.5px] font-normal text-amber-700" title={`Các timesheet cộng ${signed(r.congRaw)} công nhưng tổng công tháng không vượt công chuẩn ${standardDays(r.month)}`}>
                            đã chặn ở công chuẩn
                          </span>
                        )}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{num(r.congChot + r.cong)}</td>
                      <td className={erp.td}>
                        <Tag cls={PROC_CLS[r.status]}>{STATUS_LABEL[r.status]}</Tag>
                      </td>
                      <td className={`${erp.td} border-r-0 whitespace-nowrap text-[11.5px] text-slate-600`}>
                        {r.processed ? (
                          <>
                            {r.processed.by}
                            <span className="block text-slate-400">{fmtDateTime(r.processed.at)}</span>
                          </>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={14} className="border border-slate-200 border-x-0 bg-[#f4f7fb] px-4 py-2.5">
                          <table className={`${erp.table} bg-white`}>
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
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={14} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    {all.length ? 'Không có nhân sự nào phù hợp.' : `Không có công phát sinh sau chốt cho kỳ ${fmtMonth(period)}.`}
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0">
                <tr className={erp.totalRow}>
                  <td colSpan={6} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} nhân sự)
                  </td>
                  <td className={`${erp.td} text-center`}>{sum(rows, (r) => r.changes.length)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.congUp))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.congDown))}</td>
                  <td className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{signed(sum(rows, (r) => r.cong))}</td>
                  <td colSpan={3} className={`${erp.td} border-r-0`} />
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
    if (!closed) return flash(`Tháng ${fmtMonth(month)} chưa chốt công — thay đổi đi thẳng vào bảng công, không vào báo cáo.`, 'error');
    if (!date.startsWith(month)) return flash(`Ngày làm việc phải thuộc tháng ${fmtMonth(month)}.`, 'error');
    if (h(before) === h(after)) return flash('Giờ trước và giờ sau bằng nhau — không có chênh lệch.', 'error');
    const d = new Date(date);
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const weekFrom = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
    const byHr = action === 'FORCE_APPROVE' || action === 'UNLOCK_APPROVE';
    addLateChange({ empId, weekFrom, project, pm: 'PHẠM TIẾN ĐẠT', actor: byHr ? CURRENT_HR : 'PHẠM TIẾN ĐẠT', action, days: [{ date, before: h(before), after: h(after), other: h(other) }] });
    flash('Đã ghi nhận thay đổi sau chốt vào báo cáo');
    onClose();
  };
  return (
    <AttModal
      title="Giả lập PM / HCNS thao tác sau chốt"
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
        Chỉ có trong prototype — mô phỏng một lần PM / HCNS thao tác timesheet sau khi tháng {fmtMonth(month)} đã chốt công.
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
