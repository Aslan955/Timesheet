/**
 * Tab "Công phát sinh sau chốt" của màn Tổng hợp công (brainstorm chot-cong-thang, 11/12/2026).
 *  Kỳ nhận T = khoản của tháng phát sinh T − 1 được duyệt / từ chối / duyệt lại sau mốc chốt công tháng đó.
 *  Tầng 1: nhân sự × tháng phát sinh (giờ ±, công ±, trạng thái xử lý). Tầng 2: từng timesheet.
 *  HCNS nhập tay vào lương (truy lĩnh / truy thu) rồi tích "Đã xử lý".
 */
import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Download, FlaskConical, RotateCcw, Search, Undo2, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  ACTION_LABEL, ChangeAction, LATE_EMPLOYEES, LateSummary, ProcStatus, STATUS_LABEL, CURRENT_HR,
  addLateChange, addMonths, buildReport, changeCong, changeHours, fmtDate, fmtDateTime, fmtMonth,
  markProcessed, resetClosingDemo, standardDays, useClosing, weekLabel,
} from '../business/attendanceClosingStore';

const signed = (x: number, unit = '') => `${x > 0 ? '+' : ''}${x.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}${unit}`;
const tone = (x: number) => (x > 0 ? 'text-emerald-700' : x < 0 ? 'text-rose-700' : 'text-slate-500');
const STATUS_CLS: Record<ProcStatus, string> = {
  todo: 'bg-rose-50 text-rose-700 border-rose-200',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  changed: 'bg-amber-50 text-amber-800 border-amber-200',
};

interface Props {
  period: string;
  onPeriodChange: (m: string) => void;
}

export const AttendanceLateReport: React.FC<Props> = ({ period, onPeriodChange }) => {
  const st = useClosing();
  const month = addMonths(period, -1);
  const closing = st.closings[month];
  const rows = useMemo(() => buildReport(st, period), [st, period]);

  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState<'all' | ProcStatus>('all');
  const [open, setOpen] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [sim, setSim] = useState(false);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const say = (text: string, ok = true) => {
    setToast({ text, ok });
    setTimeout(() => setToast(null), 4000);
  };

  const view = rows.filter((r) => {
    const k = q.trim().toLowerCase();
    const hit = !k || r.fullName.toLowerCase().includes(k) || r.empId.toLowerCase().includes(k);
    return hit && (fStatus === 'all' || r.status === fStatus);
  });
  const todo = rows.filter((r) => r.status !== 'done').length;
  const sum = (f: (r: LateSummary) => number) => rows.reduce((s, r) => s + f(r), 0);

  const toggleProcessed = (done: boolean) => {
    const pick = rows.filter((r) => sel.includes(r.empId));
    if (!pick.length) return say('Vui lòng chọn ít nhất một nhân sự.', false);
    markProcessed(pick.map((r) => ({ empId: r.empId, month, hours: r.hours, cong: r.cong })), done);
    setSel([]);
    say(done ? `Đã đánh dấu đã xử lý ${pick.length} nhân sự.` : `Đã bỏ đánh dấu ${pick.length} nhân sự.`);
  };

  const exportExcel = () => {
    if (!view.length) return say(`Không có công phát sinh sau chốt cho kỳ ${fmtMonth(period)}.`, false);
    const sheet1 = view.map((r) => ({
      'Mã NV': r.empId, 'Họ tên': r.fullName, Division: r.division, 'Tháng phát sinh': fmtMonth(r.month),
      'Số timesheet': r.changes.length, 'Giờ tăng': r.hoursUp, 'Giờ giảm': r.hoursDown, 'Giờ chênh': r.hours,
      'Công đã chốt': r.congChot, 'Công chênh': r.cong, 'Công sau điều chỉnh': r.congChot + r.cong,
      'Trạng thái': STATUS_LABEL[r.status], 'Người xử lý': r.processed?.by ?? '', 'Ngày xử lý': r.processed ? fmtDateTime(r.processed.at) : '',
    }));
    const sheet2 = view.flatMap((r) => r.changes.map((c) => ({
      'Mã NV': r.empId, 'Họ tên': r.fullName, Tuần: weekLabel(c.weekFrom), 'Dự án': c.project, PM: c.pm,
      'Hành động': ACTION_LABEL[c.action], 'Người thao tác': c.actor, 'Thời điểm': fmtDateTime(c.at),
      'Ngày tính': c.days.map((d) => fmtDate(d.date).slice(0, 5)).join(', '),
      'Giờ trước': c.days.reduce((s, d) => s + d.before, 0), 'Giờ sau': c.days.reduce((s, d) => s + d.after, 0),
      'Giờ chênh': changeHours(c), 'Công chênh': changeCong(c), 'Ghi chú': c.note ?? '',
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1), 'Tong hop');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2), 'Chi tiet');
    XLSX.writeFile(wb, `Cong-phat-sinh-sau-chot_ky-${period}.xlsx`);
    say(`Đã xuất ${view.length} nhân sự ra Excel.`);
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className={`fixed top-18 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg border-l-4 font-bold text-xs ${toast.ok ? 'bg-emerald-50 text-emerald-800 border-emerald-500' : 'bg-rose-50 text-rose-800 border-rose-500'}`}>
          <AlertCircle size={16} />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Kỳ nhận + mốc chốt */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-end gap-4">
        <div className="flex flex-col space-y-1">
          <label className="text-[10px] font-bold text-slate-500 uppercase pl-1">Kỳ nhận (tính lương)</label>
          <input type="month" value={period} onChange={(e) => e.target.value && onPeriodChange(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold" />
        </div>
        <div className="text-xs text-slate-600 font-semibold leading-5">
          Công của <b>tháng {fmtMonth(month)}</b>{' '}
          {closing ? <>đã chốt lúc <b>{fmtDateTime(closing.closedAt)}</b> bởi {closing.closedBy}. Các thay đổi duyệt sau mốc này được liệt kê dưới đây.</>
            : <span className="text-amber-700">chưa chốt công — chưa có khoản phát sinh sau chốt.</span>}
          <div className="text-[11px] text-slate-400">Công chuẩn tháng {fmtMonth(month)}: {standardDays(month)} công.</div>
        </div>
      </div>

      {/* Ô số */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Nhân sự có phát sinh', value: `${rows.length}`, cls: 'text-slate-800' },
          { label: 'Giờ tăng', value: signed(sum((r) => r.hoursUp), ' giờ'), cls: 'text-emerald-700' },
          { label: 'Giờ giảm', value: signed(sum((r) => r.hoursDown), ' giờ'), cls: 'text-rose-700' },
          { label: 'Công chênh (cộng / trừ)', value: signed(sum((r) => r.cong), ' công'), cls: tone(sum((r) => r.cong)) },
          { label: 'Chưa xử lý', value: `${todo}`, cls: todo ? 'text-rose-700' : 'text-emerald-700' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
            <div className="text-[10px] font-bold uppercase text-slate-500">{k.label}</div>
            <div className={`text-lg font-black ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Thanh lọc + thao tác */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="relative">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mã nhân viên hoặc Tên..."
              className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold w-60" />
            <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
          </div>
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value as 'all' | ProcStatus)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold">
            <option value="all">Tất cả trạng thái</option>
            {(Object.keys(STATUS_LABEL) as ProcStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => toggleProcessed(true)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg flex items-center gap-1">
            <CheckCircle2 size={12} /> Đánh dấu đã xử lý
          </button>
          <button type="button" onClick={() => toggleProcessed(false)} className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs rounded-lg flex items-center gap-1">
            <Undo2 size={12} /> Bỏ đánh dấu
          </button>
          <button type="button" onClick={exportExcel} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg flex items-center gap-1">
            <Download size={12} /> Xuất Excel
          </button>
          <button type="button" onClick={() => setSim(true)} className="px-3 py-1.5 bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 font-bold text-xs rounded-lg flex items-center gap-1" title="Chỉ có trong prototype">
            <FlaskConical size={12} /> Giả lập duyệt sau chốt
          </button>
        </div>
      </div>

      {/* Bảng tầng 1 + tầng 2 */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0b2545] text-white text-[10.5px] font-black uppercase tracking-wider">
                <th className="py-3 px-3 w-10 text-center">
                  <input type="checkbox" checked={view.length > 0 && view.every((r) => sel.includes(r.empId))}
                    onChange={(e) => setSel(e.target.checked ? view.map((r) => r.empId) : [])} className="accent-orange-500" />
                </th>
                <th className="py-3 px-2 w-8" />
                <th className="py-3 px-3">Mã NV</th>
                <th className="py-3 px-3">Tên nhân viên</th>
                <th className="py-3 px-3">Division</th>
                <th className="py-3 px-3 text-center">Tháng phát sinh</th>
                <th className="py-3 px-3 text-center">Số timesheet</th>
                <th className="py-3 px-3 text-right">Giờ tăng</th>
                <th className="py-3 px-3 text-right">Giờ giảm</th>
                <th className="py-3 px-3 text-right bg-[#134074]">Giờ chênh</th>
                <th className="py-3 px-3 text-right">Công đã chốt</th>
                <th className="py-3 px-3 text-right bg-[#134074]">Công chênh</th>
                <th className="py-3 px-3 text-right">Công sau điều chỉnh</th>
                <th className="py-3 px-3">Trạng thái</th>
                <th className="py-3 px-3">Xử lý</th>
              </tr>
            </thead>
            <tbody className="text-[11.5px] text-slate-700 font-semibold">
              {view.length === 0 && (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-slate-400">
                    {rows.length === 0 ? `Không có công phát sinh sau chốt cho kỳ ${fmtMonth(period)}.` : 'Không có nhân sự nào khớp bộ lọc.'}
                  </td>
                </tr>
              )}
              {view.map((r) => {
                const isOpen = open.includes(r.empId);
                return (
                  <React.Fragment key={r.empId}>
                    <tr className={`border-t border-slate-100 hover:bg-slate-50 ${sel.includes(r.empId) ? 'bg-blue-50/40' : ''}`}>
                      <td className="py-2.5 px-3 text-center">
                        <input type="checkbox" checked={sel.includes(r.empId)} className="accent-orange-500"
                          onChange={(e) => setSel(e.target.checked ? [...sel, r.empId] : sel.filter((x) => x !== r.empId))} />
                      </td>
                      <td className="px-2">
                        <button type="button" onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.empId) : [...open, r.empId])} className="p-1 rounded hover:bg-slate-100 text-slate-500" title="Xem từng timesheet">
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{r.empId}</td>
                      <td className="py-2.5 px-3 uppercase text-slate-900">{r.fullName}</td>
                      <td className="py-2.5 px-3 text-slate-500">{r.division}</td>
                      <td className="py-2.5 px-3 text-center">{fmtMonth(r.month)}</td>
                      <td className="py-2.5 px-3 text-center">{r.changes.length}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{r.hoursUp ? signed(r.hoursUp) : '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-700">{r.hoursDown ? signed(r.hoursDown) : '—'}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-black bg-slate-50 ${tone(r.hours)}`}>{signed(r.hours)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.congChot}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-black bg-slate-50 ${tone(r.cong)}`}>
                        {signed(r.cong)}
                        {r.capped && <div className="text-[10px] font-semibold text-amber-700" title={`Giờ quy đổi ${signed(r.congRaw)} công nhưng tổng công không vượt công chuẩn ${standardDays(r.month)}`}>đã chặn ở công chuẩn</div>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.congChot + r.cong}</td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-black ${STATUS_CLS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                      </td>
                      <td className="py-2.5 px-3 text-[10.5px] text-slate-500 whitespace-nowrap">
                        {r.processed ? <>{r.processed.by}<br />{fmtDateTime(r.processed.at)}</> : '—'}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={15} className="px-6 py-3">
                          <table className="w-full text-[11px] border border-slate-200 bg-white rounded-lg">
                            <thead>
                              <tr className="bg-slate-100 text-slate-600 font-black uppercase text-[10px]">
                                <th className="py-2 px-2 text-left">Tuần</th>
                                <th className="py-2 px-2 text-left">Dự án</th>
                                <th className="py-2 px-2 text-left">PM</th>
                                <th className="py-2 px-2 text-left">Hành động</th>
                                <th className="py-2 px-2 text-left">Người thao tác · Thời điểm</th>
                                <th className="py-2 px-2 text-left">Ngày tính</th>
                                <th className="py-2 px-2 text-right">Giờ trước</th>
                                <th className="py-2 px-2 text-right">Giờ sau</th>
                                <th className="py-2 px-2 text-right">Giờ chênh</th>
                                <th className="py-2 px-2 text-right">Công chênh</th>
                                <th className="py-2 px-2 text-left">Ghi chú</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.changes.map((c) => (
                                <tr key={c.id} className="border-t border-slate-100">
                                  <td className="py-1.5 px-2 whitespace-nowrap">{weekLabel(c.weekFrom)}</td>
                                  <td className="py-1.5 px-2 font-mono">{c.project}</td>
                                  <td className="py-1.5 px-2">{c.pm}</td>
                                  <td className="py-1.5 px-2">{ACTION_LABEL[c.action]}</td>
                                  <td className="py-1.5 px-2 whitespace-nowrap">{c.actor}<br /><span className="text-slate-400">{fmtDateTime(c.at)}</span></td>
                                  <td className="py-1.5 px-2">{c.days.map((d) => fmtDate(d.date).slice(0, 5)).join(', ')}</td>
                                  <td className="py-1.5 px-2 text-right font-mono">{c.days.reduce((s, d) => s + d.before, 0)}</td>
                                  <td className="py-1.5 px-2 text-right font-mono">{c.days.reduce((s, d) => s + d.after, 0)}</td>
                                  <td className={`py-1.5 px-2 text-right font-mono font-bold ${tone(changeHours(c))}`}>{signed(changeHours(c))}</td>
                                  <td className={`py-1.5 px-2 text-right font-mono font-bold ${tone(changeCong(c))}`}>{signed(changeCong(c))}</td>
                                  <td className="py-1.5 px-2 text-slate-500">{c.note ?? ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 text-[11px] text-slate-500 leading-5">
          Công chênh tính theo công thức bảng công: mỗi ngày tối đa 8 giờ (gồm giờ dự án khác, nghỉ phép, lễ đã tính trong ngày);
          tổng công tháng không vượt công chuẩn. Giờ của ngày thuộc tháng chưa chốt không tính ở đây mà vào bảng công tháng đó.
          HCNS nhập phần chênh vào lương kỳ {fmtMonth(period)} (truy lĩnh / truy thu) rồi tích <b>Đã xử lý</b>.
        </div>
      </div>

      {sim && <SimulateModal month={month} closed={!!closing} onClose={() => setSim(false)} onDone={say} />}
    </div>
  );
};

// ---------------- Giả lập (chỉ prototype) ----------------
const SimulateModal: React.FC<{ month: string; closed: boolean; onClose: () => void; onDone: (t: string, ok?: boolean) => void }> = ({ month, closed, onClose, onDone }) => {
  const [empId, setEmpId] = useState(LATE_EMPLOYEES[0].empId);
  const [date, setDate] = useState(`${month}-20`);
  const [action, setAction] = useState<ChangeAction>('APPROVE');
  const [project, setProject] = useState('IMIS-2026');
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(8);
  const [other, setOther] = useState(0);

  const submit = () => {
    if (!closed) return onDone(`Tháng ${fmtMonth(month)} chưa chốt công — thay đổi đi thẳng vào bảng công, không vào báo cáo.`, false);
    if (!date.startsWith(month)) return onDone(`Ngày phải thuộc tháng ${fmtMonth(month)}.`, false);
    if (before === after) return onDone('Giờ trước và giờ sau bằng nhau — không có chênh lệch.', false);
    const d = new Date(date);
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const weekFrom = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    addLateChange({ empId, weekFrom, project, pm: 'PHẠM TIẾN ĐẠT', actor: action === 'FORCE_APPROVE' || action === 'UNLOCK_APPROVE' ? CURRENT_HR : 'PHẠM TIẾN ĐẠT', action, days: [{ date, before, after, other }] });
    onDone('Đã ghi nhận thay đổi sau chốt vào báo cáo.');
    onClose();
  };
  const num = (v: number, f: (n: number) => void) => (
    <input type="number" min={0} max={24} step={0.5} value={v} onChange={(e) => f(Math.max(0, Number(e.target.value) || 0))}
      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold" />
  );
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <div className="font-black text-sm text-slate-800 flex items-center gap-2"><FlaskConical size={15} className="text-violet-600" /> Giả lập PM / HCNS thao tác sau chốt</div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-100"><X size={16} /></button>
        </div>
        <div className="p-5 grid grid-cols-2 gap-3 text-xs">
          <label className="col-span-2 flex flex-col gap-1 font-bold text-slate-600">Nhân viên
            <select value={empId} onChange={(e) => setEmpId(e.target.value)} className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold">
              {LATE_EMPLOYEES.map((e) => <option key={e.empId} value={e.empId}>{e.empId} — {e.fullName}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Hành động
            <select value={action} onChange={(e) => setAction(e.target.value as ChangeAction)} className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold">
              {(Object.keys(ACTION_LABEL) as ChangeAction[]).map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Dự án
            <input value={project} onChange={(e) => setProject(e.target.value)} className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold" />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Ngày làm việc (thuộc tháng {fmtMonth(month)})
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold" />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Giờ khác đã tính trong ngày{num(other, setOther)}</label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Giờ trước thao tác{num(before, setBefore)}</label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Giờ sau thao tác{num(after, setAfter)}</label>
          <p className="col-span-2 text-[11px] text-slate-500">Ví dụ: duyệt mới = trước 0, sau 8 · từ chối dòng đã duyệt = trước 8, sau 0 · ngày đã có 2 giờ dự án khác thì nhập "Giờ khác" = 2.</p>
        </div>
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200">
          <button type="button" onClick={() => { resetClosingDemo(); onDone('Đã khôi phục dữ liệu mẫu.'); onClose(); }} className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1">
            <RotateCcw size={12} /> Khôi phục dữ liệu mẫu
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold">Huỷ</button>
            <button type="button" onClick={submit} className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-bold">Ghi nhận</button>
          </div>
        </div>
      </div>
    </div>
  );
};
