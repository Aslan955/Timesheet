/**
 * Timesheet V3 › tab "Tổng hợp công" — HCNS toàn công ty; trưởng khối chỉ xem khối mình (onlyDivision); nhân viên, PM chỉ xem dòng của mình (onlyUser) (25/12/2026). Dựng theo màn /TimeAttendance trên production:
 *  tìm / lọc, Tính lại công, Xem Preview (bảng theo ngày), Xuất dữ liệu, Gửi Email.
 *  Số công CHỈ XEM (người dùng chốt 24/12/2026): không sửa tay, không có nút Lưu; số lấy từ timesheet và đơn phép đã duyệt.
 *  Khoá / Mở khoá dòng chọn / bấm ổ khoá từng dòng: y như HandleLock, HandleUnlockSelected, ToggleRowLock (người dùng chốt 24/12/2026):
 *  phải chọn ít nhất 1 nhân viên, làm ngay không hỏi lại; kỳ lương tháng đó đã khoá thì không mở được. Khoá thì giữ số tại lúc khoá.
 *  Khoá công ⇒ chốt luôn onsite đã duyệt của người đó ở Báo cáo Onsite; mở khoá công không đụng tới onsite.
 *  Tháng chưa khoá là số tạm tính đến hôm nay. Có nhắc ngày chưa submit, giờ chờ duyệt trước hạn khoá; chưa nộp phạt đúng hạn thì chỉ cảnh báo (người dùng chốt 25/12/2026).
 *  Tính lại công chỉ đổi dòng chưa khoá; chỉ gửi mail cho người đã khoá.
 *  Nhân viên staffing: giờ lấy từ Staffing Timesheet của iMIS, coi là Đã duyệt (người dùng chốt 25/12/2026).
 * Công thức + số đã lưu: ./hcnsAttendanceData.ts.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, Calculator, CalendarCheck, ClipboardList, Download, Eye, Filter, Lock, Mail, Search, Unlock } from 'lucide-react';
import { Btn, Panel, Tag, erp } from '../erp/Erp';
import { TablePager, usePaging } from '../erp/Paging';
import { AttModal, Flash, MonthField } from '../AttendanceLateReport';
import { closeOnsiteOfEmployees } from '../OnsiteReportPage';
import { nowIso } from '../../onsite/onsiteData';
import { useOnsite } from '../../onsite/OnsiteContext';
import { CURRENT_HR, addMonths, buildReport, fmtMonth, lockPeople, locksOf, unlockPeople, useClosing } from '../../business/attendanceClosingStore';
import { isRemoved, paidAt, useFines } from '../../business/lateFineStore';
import { STAFFING, STAFFING_HINT, TsLeave, TsWorklog, daysBetween, dmy, fineDay, lateItems, lockDay, monthRange, nowLocal } from './tsV3Data';
import { AttNumbers, AttRow, DAY_META, attSession, computeMonth, dayKind, mergeLocks, pendingOf, standardOf } from './hcnsAttendanceData';

const num = (x: number) => (Math.round(x * 100) / 100).toLocaleString('en-US');
const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'vi'));
type MailGroup = 'sent' | 'error' | 'skipped';
interface MailItem { name: string; email: string; group: MailGroup; note?: string }
const MAIL_META: Record<MailGroup, { label: string; cls: string }> = {
  sent: { label: 'Đã gửi', cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
  error: { label: 'Lỗi', cls: 'bg-rose-50 text-rose-700 border-rose-300' },
  skipped: { label: 'Bỏ qua', cls: 'bg-slate-50 text-slate-600 border-slate-300' },
};

const Pick: React.FC<{ label: string; value: string; onChange: (v: string) => void; options: [string, string][]; all: string; testId?: string }> = ({ label, value, onChange, options, all, testId }) => (
  <label className="flex items-center gap-1.5">
    <span className="text-slate-600">{label}</span>
    <select className={`${erp.input} h-7 max-w-44`} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
      <option value="">{all}</option>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  </label>
);

export const HcnsAttendance: React.FC<{
  logs: TsWorklog[];
  leaves: TsLeave[];
  today: string;
  month: string; // yyyy-MM
  onMonthChange: (m: string) => void;
  flash: Flash;
  onlyDivision?: string; // trưởng khối: chỉ thấy khối này, không thao tác
  onlyUser?: string; // nhân viên, PM: chỉ dòng của mình
}> = ({ logs, leaves, today, month, onMonthChange, flash, onlyDivision, onlyUser }) => {
  const readOnly = !!onlyDivision || !!onlyUser;
  const cs = useClosing();
  const onsite = useOnsite();
  const payrollLocked = !!cs.payrollLocked[month];
  const std = standardOf(month);
  const { start, end } = monthRange(`${month}-01`);

  const [q, setQ] = useState('');
  const [fCompany, setFCompany] = useState('');
  const [fDiv, setFDiv] = useState('');
  const [fDept, setFDept] = useState('');
  const [fLock, setFLock] = useState('');
  const [fRemind, setFRemind] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [dlg, setDlg] = useState<null | 'recalc' | 'mail' | 'result'>(null);
  const [deadline, setDeadline] = useState('');
  const [force, setForce] = useState(false);
  const [result, setResult] = useState<MailItem[] | null>(null);

  const calc = useMemo(() => computeMonth(logs, leaves, month, today), [logs, leaves, month, today]);
  const allIds = useMemo(() => calc.map((r) => r.p.id), [calc]);
  const all: AttRow[] = useMemo(() => mergeLocks(calc, locksOf(cs, month, allIds)).filter((r) => (!onlyDivision || r.p.division === onlyDivision) && (!onlyUser || r.p.id === onlyUser)), [calc, cs, month, allIds, onlyDivision, onlyUser]);
  // Nhắc trước khoá: ngày chưa submit + giờ chờ duyệt của người chưa khoá
  const pending = useMemo(() => pendingOf(logs, leaves, month, today), [logs, leaves, month, today]);
  const needs = (r: AttRow) => !r.locked && (pending[r.p.id].days > 0 || pending[r.p.id].hours > 0);
  const remind = all.filter(needs);
  // Chưa nộp phạt tháng trước mà đã qua hạn ⇒ cảnh báo ở công tháng này, không đổi số công
  const fines = useFines();
  const prev = addMonths(month, -1);
  const unpaidFine = useMemo(() => {
    if (today <= fineDay(prev)) return new Set<string>();
    const r = monthRange(`${prev}-01`);
    return new Set(lateItems(logs, leaves, daysBetween(r.start, r.end), nowLocal()).filter((x) => !isRemoved(fines, x.id) && !paidAt(fines, x)).map((x) => x.who));
  }, [logs, leaves, prev, today, fines]);
  const needle = q.trim().toLowerCase();
  const rows = all.filter(
    (r) =>
      (!needle || [r.p.name, r.code, r.username].some((x) => x.toLowerCase().includes(needle))) &&
      (!fCompany || r.company === fCompany) &&
      (!fDiv || r.p.division === fDiv) &&
      (!fDept || r.dept === fDept) &&
      (!fLock || r.locked === (fLock === 'locked')) &&
      (!fRemind || needs(r)),
  );
  const pg = usePaging(rows);
  const picked = all.filter((r) => sel.includes(r.p.id));

  // Đổi bộ lọc thì bỏ các dòng đang chọn (như màn hiện tại)
  const f = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSel([]);
  };
  const reset = () => (setFRemind(false), [setQ, setFCompany, setFDiv, setFDept, setFLock].forEach((s) => f(s)('')));
  const opts = (get: (r: AttRow) => string) => uniq(all.map(get)).map((x): [string, string] => [x, x]);
  const numbers = (r: AttRow): AttNumbers => ({ actual: r.actual, paid: r.paid, unpaid: r.unpaid, payable: r.payable });

  // ---- Thao tác ----
  const guard = () => {
    if (picked.length) return true;
    flash('Vui lòng chọn ít nhất một nhân viên.', 'error');
    return false;
  };
  const setLock = (list: AttRow[], on: boolean) => {
    const change = list.filter((r) => r.locked !== on).map((r) => ({ id: r.p.id, code: r.code, n: numbers(r) }));
    if (!on && change.length && payrollLocked) {
      flash(`Lỗi khi mở khoá: kỳ lương tháng ${fmtMonth(month)} đã khoá.`, 'error');
      return false;
    }
    if (change.length) (on ? lockPeople : unlockPeople)(month, change, allIds);
    return true;
  };
  /** Chốt onsite đã duyệt của những người vừa khoá công; trả về câu báo thêm. */
  const closeOnsite = (list: AttRow[]) => {
    const [y, m] = month.split('-').map(Number);
    if (onsite.periods.some((p) => p.year === y && p.month === m && p.locked)) return '';
    const res = closeOnsiteOfEmployees(onsite.records, onsite.closings, list.map((r) => r.code), y, m, CURRENT_HR, nowIso());
    if (!res.count) return '';
    onsite.setRecords(res.records);
    onsite.setClosings(res.closings);
    return ` Đã chốt ${res.count} đơn onsite.`;
  };
  /** Người có công chênh đã trả vào lương tháng sau: mở khoá rồi khoá lại thì hệ thống tự trừ phần đã trả (người dùng chốt 25/12/2026). */
  const paidNote = (list: AttRow[], on: boolean) => {
    const next = fmtMonth(addMonths(month, 1));
    const paid = new Map(buildReport(cs, month).filter((x) => x.status === 'paid' && x.cong).map((x) => [x.empId, x.cong]));
    const names = list.filter((r) => r.locked !== on && paid.has(r.code)).map((r) => `${r.p.name} (${num(paid.get(r.code)!)} công)`);
    if (!names.length) return '';
    return on ? ` Đã trừ phần công chênh đã trả vào lương tháng ${next}: ${names.join(', ')}.` : ` ${names.join(', ')} đã trả vào lương tháng ${next}, khi khoá lại hệ thống tự trừ phần này.`;
  };
  const lockSelected = (on: boolean) => {
    if (guard() && setLock(picked, on)) flash(`${on ? 'Đã khoá' : 'Đã mở khoá'} bảng công của ${picked.length} nhân viên được chọn!${on ? closeOnsite(picked) : ''}${paidNote(picked, on)}`);
  };
  const toggleRow = (r: AttRow) => {
    if (setLock([r], !r.locked)) flash(`${r.locked ? 'Đã mở khoá' : 'Đã khoá'} bảng công của nhân viên ${r.p.name}.${r.locked ? '' : closeOnsite([r])}${paidNote([r], !r.locked)}`);
  };
  const recalc = () => {
    setSel([]);
    setDlg(null);
    flash(`Đã tính lại công tháng ${fmtMonth(month)}`);
  };
  const openMail = () => {
    if (!guard()) return;
    setDeadline('');
    setForce(false);
    setDlg('mail');
  };
  const send = (list: AttRow[], again: boolean) => {
    const mailed = attSession.mailed[month] ?? [];
    const items = list.map((r): MailItem => {
      const base = { name: r.p.name, email: r.email };
      if (!r.locked) return { ...base, group: 'skipped', note: 'Chưa khoá công' };
      if (!r.email) return { ...base, group: 'error', note: 'Không có email' };
      if (mailed.includes(r.p.id) && !again) return { ...base, group: 'skipped', note: 'Đã nhận trong kỳ này' };
      return { ...base, group: 'sent' };
    });
    attSession.mailed[month] = [...new Set([...mailed, ...list.filter((_, i) => items[i].group === 'sent').map((r) => r.p.id)])];
    setResult(items);
    setSel([]);
    setDlg('result');
  };

  // ---- Xuất Excel ----
  const HEAD = ['STT', 'Mã nhân viên', 'Tên nhân viên', 'Tên đăng nhập', 'Công ty', 'Division', 'Bộ phận', 'Kỳ công tháng', 'Số ngày làm thực tế', 'Nghỉ có phép', 'Nghỉ không phép', 'Nghỉ lễ', 'Tổng công tính lương', 'Khoá'];
  const days = daysBetween(start, end);
  const SUMS: [string, (r: AttRow) => number][] = [
    ['Tổng công thực tế', (r) => r.actual],
    ['Công chuẩn trong tháng', () => std],
    ['Nghỉ lễ trong tháng', (r) => r.holidays],
    ['Nghỉ phép trong tháng', (r) => r.paid],
    ['Phép tồn tháng trước', (r) => r.remainLeave + r.paid],
    ['Nghỉ phép có lương', (r) => r.paid],
    ['Phép tồn tháng này', (r) => r.remainLeave],
    ['Nghỉ phép không lương', (r) => r.unpaid],
    ['Công TT gồm nghỉ phép', (r) => Math.max(0, r.payable - r.holidays)],
    ['Tổng công tính lương', (r) => r.payable],
  ];
  const cellH = (r: AttRow, d: string) => r.work[d] || r.leave[d] || 0;
  const exportXlsx = (byDay: boolean) => {
    const aoa = byDay
      ? [
          ['STT', 'MNV', 'Họ tên', 'Division', 'Bộ phận', 'Email', 'Username', ...days.map((d) => d.slice(8)), ...SUMS.map(([h]) => h), 'Công ty'],
          ...rows.map((r, i) => [i + 1, r.code, r.p.name, r.p.division, r.dept, r.email, r.username, ...days.map((d) => cellH(r, d) || ''), ...SUMS.map(([, g]) => g(r)), r.company]),
        ]
      : [HEAD, ...rows.map((r, i) => [i + 1, r.code, r.p.name, r.username, r.company, r.p.division, r.dept, fmtMonth(month), r.actual, r.paid, r.unpaid, r.holidays, r.payable, r.locked ? 'Đã khoá' : 'Chưa khoá'])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), byDay ? 'Bang cham cong' : 'Tong hop cong');
    XLSX.writeFile(wb, `${byDay ? 'Bang_cham_cong' : 'Tong_hop_cong'}_${month.replace('-', '_')}.xlsx`);
    flash(`Đã xuất ${rows.length} nhân viên ra Excel`);
  };

  const th = `${erp.th} border-t-0 align-middle`;
  const canSel = rows.length > 0;
  const allSel = canSel && rows.every((r) => sel.includes(r.p.id));
  const cellNum = (r: AttRow, key: 'actual' | 'paid' | 'unpaid', cls: string) => <span className={r[key] ? `font-semibold ${cls}` : 'text-slate-400'}>{num(r[key])}</span>;
  const empty = (span: number) =>
    !rows.length && (
      <tr>
        <td colSpan={span} className={`${erp.td} py-8 text-center text-slate-500`}>
          {all.length ? 'Không có nhân viên phù hợp. ' : `Chưa có dữ liệu công tháng ${fmtMonth(month)}.`}
          {all.length > 0 && (
            <button type="button" className="text-[#1f5fa8] font-semibold hover:underline cursor-pointer" onClick={reset}>
              Bỏ lọc
            </button>
          )}
        </td>
      </tr>
    );

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="att-filter">
        {preview && (
          <Btn icon={ArrowLeft} className="!h-7 !px-2.5" onClick={() => setPreview(false)} data-testid="att-back">
            Tổng hợp công
          </Btn>
        )}
        <span className="flex items-center gap-1.5 font-semibold text-[#1e3a5f] pr-3 border-r border-slate-200 whitespace-nowrap">
          <Filter size={13} className="text-[#1f5fa8]" />
          Lọc
        </span>
        <span className="flex items-center gap-1.5">
          <span className="text-slate-600">Kỳ công</span>
          <MonthField value={month} onChange={onMonthChange} testId="att-month" />
        </span>
        {!onlyUser && <span className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => f(setQ)(e.target.value)} placeholder="Mã hoặc tên nhân viên" className={`${erp.input} h-7 w-48 pl-7`} data-testid="att-q" />
        </span>}
        {!onlyUser && <Pick label="Công ty" value={fCompany} onChange={f(setFCompany)} options={opts((r) => r.company)} all="Tất cả" />}
        {!readOnly && <Pick label="Division" value={fDiv} onChange={f(setFDiv)} options={opts((r) => r.p.division)} all="Tất cả" testId="att-div" />}
        {!onlyUser && <Pick label="Bộ phận" value={fDept} onChange={f(setFDept)} options={opts((r) => r.dept)} all="Tất cả" />}
        {!preview && !onlyUser && <Pick label="Khoá" value={fLock} onChange={f(setFLock)} options={[['locked', 'Đã khoá'], ['open', 'Chưa khoá']]} all="Tất cả" testId="att-lock" />}
        <span className="ml-auto text-slate-500 whitespace-nowrap">
          {dmy(start)} – {dmy(end)} · Công chuẩn <b className="text-slate-700">{std}</b> ngày · Hạn khoá công: 24h {dmy(lockDay(month))}
        </span>
      </div>

      {!readOnly && !preview && remind.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 bg-amber-50 border border-amber-300 rounded-[4px] text-[12px] text-amber-900" data-testid="att-remind">
          <span>
            Cần nhắc trước khi khoá: <b>{remind.reduce((a, r) => a + pending[r.p.id].days, 0)}</b> ngày chưa submit, <b>{num(remind.reduce((a, r) => a + pending[r.p.id].hours, 0))}h</b> chờ duyệt của <b>{remind.length}</b> nhân viên
          </span>
          <button type="button" className="font-semibold text-[#1f5fa8] hover:underline cursor-pointer" onClick={() => (setFRemind(!fRemind), setSel([]))} data-testid="att-remind-filter">
            {fRemind ? 'Xem tất cả' : 'Xem người cần nhắc'}
          </button>
        </div>
      )}

      {preview ? (
        <Panel
          title={`Bảng chấm công tháng ${fmtMonth(month)}`}
          icon={CalendarCheck}
          noPad
          actions={
            <Btn icon={Download} className="!h-7 !px-2.5" onClick={() => exportXlsx(true)} disabled={!rows.length}>
              Xuất Excel
            </Btn>
          }
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 border-b border-slate-200 text-[11.5px] text-slate-600">
            {Object.values(DAY_META).map((m) => (
              <span key={m.label} className="flex items-center gap-1">
                <span className="w-3 h-3 rounded-[2px] border border-slate-300" style={{ background: m.color }} /> {m.label}
              </span>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className={erp.table} data-testid="att-preview">
              <thead>
                <tr>
                  <th className={`${th} text-center`}>STT</th>
                  <th className={`${th} text-left`}>MNV</th>
                  <th className={`${th} text-left sticky left-0 z-[2]`}>Họ tên</th>
                  {['Division', 'Bộ phận', 'Email', 'Username'].map((h) => (
                    <th key={h} className={`${th} text-left`}>{h}</th>
                  ))}
                  {days.map((d) => (
                    <th key={d} className={`${th} !px-1 min-w-[30px] text-center`}>{d.slice(8)}</th>
                  ))}
                  {SUMS.map(([h]) => (
                    <th key={h} className={`${th} !whitespace-normal min-w-[84px] text-right leading-tight`}>{h}</th>
                  ))}
                  <th className={`${th} text-left`}>Công ty</th>
                </tr>
              </thead>
              <tbody>
                {pg.rows.map((r, i) => (
                  <tr key={r.p.id} className={erp.tr}>
                    <td className={`${erp.td} text-center text-slate-500`}>{pg.start + i + 1}</td>
                    <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                    <td className={`${erp.td} font-semibold whitespace-nowrap sticky left-0 z-[1] bg-white`}>
                      {r.p.name}
                      {STAFFING.has(r.p.id) && <span title={STAFFING_HINT} className="ml-1.5 inline-block px-1.5 rounded-[3px] border border-teal-300 bg-teal-50 text-[10.5px] font-semibold leading-4 text-teal-700">Staffing</span>}
                    </td>
                    {[r.p.division, r.dept, r.email || '—', r.username].map((x, k) => (
                      <td key={k} className={`${erp.td} whitespace-nowrap`}>{x}</td>
                    ))}
                    {days.map((d) => {
                      const k = dayKind(r, d, today);
                      const tip = [k === 'future' ? '' : DAY_META[k].label, r.work[d] ? `Công ${num(r.work[d])}h` : '', r.leave[d] ? `Phép ${num(r.leave[d])}h` : ''].filter(Boolean).join(' · ');
                      return (
                        <td key={d} title={tip ? `${dmy(d)}: ${tip}` : undefined} className={`${erp.td} !px-1 text-center`} style={k === 'future' ? undefined : { background: DAY_META[k].color }}>
                          {cellH(r, d) ? num(cellH(r, d)) : ''}
                        </td>
                      );
                    })}
                    {SUMS.map(([h, g], k) => (
                      <td key={h} className={`${erp.td} ${erp.num} ${k === SUMS.length - 1 ? 'font-bold text-orange-700' : ''}`}>{num(g(r))}</td>
                    ))}
                    <td className={`${erp.td} whitespace-nowrap`}>{r.company}</td>
                  </tr>
                ))}
                {empty(8 + days.length + SUMS.length)}
              </tbody>
            </table>
          </div>
          <TablePager {...pg} className="border-t border-slate-200" />
        </Panel>
      ) : (
        <Panel
          title={`Bảng tổng hợp công tháng ${fmtMonth(month)} (${rows.length} nhân viên)`}
          icon={CalendarCheck}
          noPad
          actions={
            <>
              {!readOnly && (
                <>
                  <Btn variant="danger" icon={Lock} className="!h-7 !px-2.5" onClick={() => lockSelected(true)} data-testid="att-lock-sel">Khoá</Btn>
                  <Btn icon={Unlock} className="!h-7 !px-2.5" title="Mở khoá các bản ghi đã chọn" onClick={() => lockSelected(false)} data-testid="att-unlock-sel">Mở khoá dòng chọn</Btn>
                  <Btn icon={Calculator} className="!h-7 !px-2.5" title="Tính toán lại công từ dữ liệu gốc cho các dòng chưa khoá" onClick={() => setDlg('recalc')} data-testid="att-recalc">Tính lại công</Btn>
                </>
              )}
              {!onlyUser && <><Btn icon={Eye} className="!h-7 !px-2.5" onClick={() => (f(setFLock)(''), setPreview(true))} data-testid="att-open-preview">Xem Preview</Btn>
              <Btn icon={Download} className="!h-7 !px-2.5" onClick={() => exportXlsx(false)} disabled={!rows.length}>Xuất dữ liệu</Btn></>}
              {!readOnly && <Btn icon={Mail} className="!h-7 !px-2.5" onClick={openMail} data-testid="att-mail">Gửi Email</Btn>}
              {result && (
                <Btn icon={ClipboardList} className="!h-7 !px-2.5" onClick={() => setDlg('result')}>Xem kết quả gửi</Btn>
              )}
            </>
          }
          footer="Đơn vị: ngày công. Tổng công tính lương = làm thực tế + nghỉ có phép + nghỉ lễ, không vượt công chuẩn. Tháng chưa khoá là số tạm tính đến hôm nay. Làm T7, CN không tính công. Chỉ tính timesheet và đơn phép đã duyệt; nhân viên staffing lấy giờ log ở Staffing Timesheet trên iMIS, không cần duyệt."
        >
          <div className="overflow-x-auto">
            <table className={erp.table} data-testid="att-table">
              <thead>
                <tr>
                  {!readOnly && <th className={`${th} w-8 text-center`}>
                    <input type="checkbox" checked={allSel} disabled={!canSel} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.p.id) : [])} className="accent-[#1f5fa8]" data-testid="att-all" />
                  </th>}
                  <th className={`${th} text-center`}>Khoá</th>
                  <th className={`${th} text-center`}>STT</th>
                  {['Mã nhân viên', 'Tên nhân viên', 'Tên đăng nhập', 'Công ty', 'Division', 'Bộ phận'].map((h) => (
                    <th key={h} className={`${th} text-left`}>{h}</th>
                  ))}
                  {['Làm thực tế', 'Nghỉ có phép', 'Nghỉ không phép', 'Nghỉ lễ', 'Tổng công tính lương'].map((h) => (
                    <th key={h} className={`${th} !whitespace-normal min-w-[88px] text-right leading-tight`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pg.rows.map((r, i) => (
                  <tr key={r.p.id} className={`${erp.tr} ${sel.includes(r.p.id) ? '!bg-[#eaf2fc]' : ''}`} data-testid={`att-row-${r.p.id}`}>
                    {!readOnly && <td className={`${erp.td} text-center`}>
                      <input type="checkbox" checked={sel.includes(r.p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.p.id] : sel.filter((x) => x !== r.p.id))} className="accent-[#1f5fa8]" />
                    </td>}
                    <td className={`${erp.td} text-center`}>
                      <button
                        type="button"
                        onClick={() => toggleRow(r)}
                        disabled={readOnly}
                        title={readOnly ? (r.locked ? 'Đã khoá' : 'Chưa khoá') : r.locked ? 'Bản ghi đã khoá (bấm để mở khoá)' : 'Bản ghi đang mở (bấm để khoá)'}
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-[4px] ${readOnly ? '' : 'cursor-pointer'} ${r.locked ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}
                        data-testid={`att-lockbtn-${r.p.id}`}
                      >
                        {r.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                    </td>
                    <td className={`${erp.td} text-center text-slate-500`}>{pg.start + i + 1}</td>
                    <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                    <td className={`${erp.td} font-semibold whitespace-nowrap`}>
                      {r.p.name}
                      {STAFFING.has(r.p.id) && <span title={STAFFING_HINT} className="ml-1.5 inline-block px-1.5 rounded-[3px] border border-teal-300 bg-teal-50 text-[10.5px] font-semibold leading-4 text-teal-700">Staffing</span>}
                      {needs(r) && <span className="block text-[10.5px] font-normal text-amber-700">{[pending[r.p.id].days ? `${pending[r.p.id].days} ngày chưa submit` : '', pending[r.p.id].hours ? `${num(pending[r.p.id].hours)}h chờ duyệt` : ''].filter(Boolean).join(' · ')}</span>}
                      {unpaidFine.has(r.p.id) && <span className="block text-[10.5px] font-normal text-rose-600" data-testid={`att-fine-${r.p.id}`}>Chưa nộp phạt tháng {fmtMonth(prev)}</span>}
                    </td>
                    {[r.username, r.company, r.p.division, r.dept].map((x, k) => (
                      <td key={k} className={`${erp.td} whitespace-nowrap`}>{x}</td>
                    ))}
                    <td className={`${erp.td} ${erp.num}`}>{cellNum(r, 'actual', 'text-[#1f5fa8]')}</td>
                    <td className={`${erp.td} ${erp.num}`}>{cellNum(r, 'paid', 'text-emerald-700')}</td>
                    <td className={`${erp.td} ${erp.num}`}>{cellNum(r, 'unpaid', 'text-rose-700')}</td>
                    <td className={`${erp.td} ${erp.num} ${r.holidays ? '' : 'text-slate-400'}`}>{num(r.holidays)}</td>
                    <td className={`${erp.td} ${erp.num} font-bold text-orange-700`} title={r.auto ? 'Chấm công tự động: luôn đủ công' : undefined}>
                      {num(r.payable)}
                    </td>
                  </tr>
                ))}
                {empty(readOnly ? 13 : 14)}
              </tbody>
            </table>
          </div>
          <TablePager {...pg} className="border-t border-slate-200" />
        </Panel>
      )}

      {dlg === 'recalc' && (
        <AttModal
          title="Tính lại công"
          icon={Calculator}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="primary" onClick={recalc} data-testid="att-recalc-ok">Tính lại</Btn>
            </>
          }
        >
          <p>
            Tính lại công tháng <b>{fmtMonth(month)}</b> từ timesheet và đơn phép đã duyệt? Người <b>chưa khoá</b> lấy số mới nhất, người đã khoá giữ nguyên.
          </p>
        </AttModal>
      )}
      {dlg === 'mail' && (
        <AttModal
          title="Gửi email bảng công"
          icon={Mail}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="primary" onClick={() => send(picked, force)} disabled={!picked.some((r) => r.locked)} data-testid="att-mail-ok">Xác nhận gửi</Btn>
            </>
          }
        >
          <p>
            Gửi email bảng công tháng {fmtMonth(month)} cho <b>{picked.length}</b> nhân viên:
          </p>
          <ul className="max-h-40 overflow-y-auto border border-slate-200 rounded-[3px] px-3 py-1.5 space-y-0.5">
            {picked.map((r) => (
              <li key={r.p.id} className="flex justify-between gap-3">
                {r.p.name}
                {!r.locked && <span className="text-amber-700">Chưa khoá công, không gửi</span>}
              </li>
            ))}
          </ul>
          <label className="block">
            <span className="block mb-1 text-slate-600">Hạn phản hồi (ghi trong email)</span>
            <input value={deadline} onChange={(e) => setDeadline(e.target.value)} placeholder="Ví dụ: trước 17h00 ngày 05/01/2027" className={erp.inputFull} />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} className="accent-[#1f5fa8]" data-testid="att-force" />
            Gửi lại cả những người đã nhận trong kỳ này
          </label>
        </AttModal>
      )}
      {dlg === 'result' && result && (
        <AttModal
          title="Kết quả gửi email"
          icon={ClipboardList}
          onClose={() => setDlg(null)}
          footer={
            <>
              {result.some((x) => x.group === 'error') && (
                <Btn className="mr-auto" onClick={() => send(all.filter((r) => result.some((x) => x.group === 'error' && x.name === r.p.name)), false)}>Gửi lại người lỗi</Btn>
              )}
              <Btn variant="primary" onClick={() => setDlg(null)}>Đóng</Btn>
            </>
          }
        >
          {(Object.keys(MAIL_META) as MailGroup[]).map((g) => {
            const list = result.filter((x) => x.group === g);
            return (
              list.length > 0 && (
                <div key={g} data-testid={`att-result-${g}`}>
                  <Tag cls={MAIL_META[g].cls}>{MAIL_META[g].label} ({list.length})</Tag>
                  <ul className="mt-1 max-h-36 overflow-y-auto space-y-0.5">
                    {list.map((x) => (
                      <li key={x.name} className="flex justify-between gap-3">
                        {x.name}
                        <span className="text-slate-500">{x.note ?? x.email}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })}
        </AttModal>
      )}
    </>
  );
};
