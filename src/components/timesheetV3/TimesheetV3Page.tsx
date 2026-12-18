/**
 * TimesheetV3Page — "Timesheet V3": lưới log work issue × ngày (kiểu Tempo), khung giao diện theo màn Báo cáo hiệu quả dự án.
 *
 *  - Thanh lọc: Nhân sự · Kỳ (Tuần / Tháng, ‹ › , Hôm nay) · Hiện issue (chọn issue hiển thị) · Nhóm theo (mặc định Dự án, các nhóm đóng sẵn; Issue / Dự án / Loại issue).
 *  - 5 ô số: Tổng giờ log, Giờ thực tế được tính công (giờ Đã duyệt, tối đa 8h/ngày), Tỷ lệ log, Ngày thiếu giờ (bấm để tô cột), Số issue có log.
 *  - Lưới: Issue (sắp xếp) · Key · Logged · mỗi ngày 1 cột (T7, CN, ngày lễ tô nền); dòng Tổng theo ngày
 *    (ngày làm việc đã qua < 8h tô đỏ, > 8h tô cam).
 *  - Màu ô giờ = trạng thái duyệt (người × dự án × tuần): Đã duyệt / Chờ duyệt / Chưa nộp / Bị từ chối / Bị khoá (BLOCK);
 *    thanh chú giải đếm giờ từng trạng thái, bấm để làm nổi trạng thái đó. Ô gộp nhiều trạng thái lấy trạng thái ưu tiên + chấm vàng.
 *  - Nghỉ phép: giờ phép phải log vào issue "Nghỉ phép" của dự án; dòng "Đơn nghỉ phép" đầu bảng đối chiếu đơn đã duyệt
 *    với giờ log phép từng ngày (⚠ khi lệch). Ngày làm việc phải log đủ 8h (gồm log phép).
 *  - Màn CHỈ XEM: không log / sửa / xoá worklog. Bấm ô có giờ → popup chi tiết worklog của issue trong ngày.
 *  - Quyền xem: nhân viên chỉ thấy mình; PM thấy thành viên dự án mình quản lý; HCNS thấy mọi người.
 * Giao diện: bộ Soft theo màn Mục tiêu kinh doanh (src/components/erp/Soft.tsx). Dữ liệu mẫu: ./tsV3Data.ts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import * as XLSX from 'xlsx';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Eye, Filter, Layers, ListChecks, Plane, Search, TriangleAlert, X } from 'lucide-react';
// Giao diện theo bộ ERP chung (giống Công nợ phải thu / phải trả) — anh Nam chốt 18/12/2026
import { Btn, ErpPage, ErpTitleBar, KpiBox, Panel, Segmented, Tag, erp } from '../erp/Erp';
import { useIsMobile } from '../erp/Mobile';
import {
  HOLIDAYS, IssueType, LEAVE_META, isLeaveIssue, PEOPLE, TsLeave, approvedLeaveHours, leavesOn, PROJECTS, Role, STATUS_META, STATUS_ORDER, STD_HOURS, TsIssue, TsStatus, TsWorklog, WD_SHORT, worstStatus,
  addDays, daysBetween, dmy, issueOf, issuesFor, isWeekend, isWorkday, monthRange, personOf, projectOf, seedData, todayIso, weekRange, weekdayOf,
} from './tsV3Data';

const fmtH = (h: number) => (Math.round(h * 100) / 100).toLocaleString('en-US');
// Bớt màu: chấm loại issue dùng một màu trung tính (loại issue xem ở tooltip)
const TYPE_CLS: Record<IssueType, string> = {
  Story: 'bg-slate-300',
  Task: 'bg-slate-300',
  Bug: 'bg-slate-300',
  'Bảo hành': 'bg-slate-300',
  'Nội bộ': 'bg-slate-300',
  'Nghỉ phép': 'bg-orange-300',
};
const TypeDot: React.FC<{ t: IssueType }> = ({ t }) => <span title={t} className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${TYPE_CLS[t]}`} />;

/** Ô giờ tô màu theo trạng thái duyệt. */
// Ô giờ chỉ hiện số, không có icon (anh Nam chốt 18/12/2026); `leave` giữ trong props cho nơi gọi, không còn vẽ biểu tượng
const HourChip: React.FC<{ h: number; st: TsStatus; mixed?: boolean; dim?: boolean; leave?: boolean; struck?: boolean }> = ({ h, st, mixed, dim, struck }) => (
  <span
    className={`relative inline-flex items-center justify-center min-w-[30px] h-[22px] px-1.5 rounded-[6px] text-[12px] font-semibold tabular-nums transition-opacity ${STATUS_META[st].cell} ${dim ? 'opacity-20' : ''} ${struck ? 'line-through decoration-2 decoration-slate-500 opacity-60' : ''}`}
  >
    {fmtH(h)}
    {mixed && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white" />}
  </span>
);

type GroupBy = 'none' | 'project' | 'type';
type SortCol = 'issue' | 'key' | 'logged';
interface Row { issue: TsIssue; byDay: Record<string, number>; total: number }
interface Group { id: string; label: React.ReactNode; rows: Row[] }

// @an-giao-dien CHỈ-PROTOTYPE: ô "Vai trò (thử)" — đổi người đang đăng nhập để thử quyền xem, không phải chức năng nghiệp vụ.
const ROLE_USER: Record<Role, string> = { member: 'u1', pm: 'u4', hcns: 'u5' };
const ROLE_LABEL: Record<Role, string> = { member: 'Nhân viên', pm: 'PM', hcns: 'HCNS' };

/** Người `viewer` (vai trò `role`) được xem bảng công của ai. */
const viewablePeople = (role: Role, viewer: string) =>
  PEOPLE.filter((p) => {
    if (role === 'hcns') return p.id !== 'u5';
    if (role === 'pm') return p.id === viewer || PROJECTS.some((pr) => pr.pm === viewer && pr.members.includes(p.id));
    return p.id === viewer;
  });

// ==========================================================================
// Page
// ==========================================================================
export const TimesheetV3Page: React.FC = () => {
  const today = todayIso();
  const mobile = useIsMobile();
  const { logs, leaves } = useMemo(() => seedData(), []);
  const [role, setRole] = useState<Role>('member');
  const viewer = ROLE_USER[role];
  const people = useMemo(() => viewablePeople(role, viewer), [role, viewer]);
  const [personId, setPersonId] = useState('u1');
  const person = people.some((p) => p.id === personId) ? personId : people[0].id;

  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [anchor, setAnchor] = useState(today);
  const range = mode === 'month' ? monthRange(anchor) : weekRange(anchor);
  const days = useMemo(() => daysBetween(range.start, range.end), [range.start, range.end]);
  const shift = (dir: 1 | -1) => setAnchor(mode === 'month' ? (dir < 0 ? addDays(range.start, -1) : addDays(range.end, 1)) : addDays(anchor, 7 * dir));

  const [groupBy, setGroupBy] = useState<GroupBy>('project');
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: 'issue', dir: 1 });
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Nhóm mặc định đóng — chỉ nhóm có trong `expanded` mới mở
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showShort, setShowShort] = useState(false);
  const [showClash, setShowClash] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** Bấm 1 ô giờ ⇒ khung danh sách worklog hiện ngay dưới ô (kiểu Jira / Tempo) — anh Nam chốt 18/12/2026.
   *  keys = các issue của ô (1 issue, cả nhóm dự án, hoặc mọi issue đang hiện ở dòng Tổng); cell = ô đang chọn để tô. */
  const [dialog, setDialog] = useState<{ keys: string[]; date: string; title: string; cell: string; top: number; bottom: number; x: number } | null>(null);
  const openLogs = (e: React.MouseEvent<HTMLElement>, keys: string[], date: string, title: string, cell: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    setDialog((cur) => (cur && cur.cell === cell ? null : { keys, date, title, cell, top: r.top, bottom: r.bottom, x: r.left + r.width / 2 }));
  };
  const selCls = (cell: string) => (dialog?.cell === cell ? '!bg-[#deebff] outline outline-2 outline-[#0052cc] -outline-offset-2' : '');
  const [leaveDay, setLeaveDay] = useState<string | null>(null);
  const [focus, setFocus] = useState<TsStatus | null>(null);

  // ---- Số liệu ----
  const myLogs = useMemo(() => logs.filter((w) => w.user === person && w.date >= range.start && w.date <= range.end), [logs, person, range.start, range.end]);
  const available = useMemo(() => issuesFor(person), [person]);
  const loggedKeys = useMemo(() => new Set(myLogs.map((w) => w.issue)), [myLogs]);
  const isVisible = (k: string) => (loggedKeys.has(k) || pinned.has(k)) && !hidden.has(k);

  const rows: Row[] = useMemo(() => {
    const keys = [...new Set([...available.map((i) => i.key), ...loggedKeys])].filter(isVisible);
    const list = keys.map((k) => {
      const byDay: Record<string, number> = {};
      myLogs.filter((w) => w.issue === k).forEach((w) => (byDay[w.date] = (byDay[w.date] || 0) + w.hours));
      return { issue: issueOf(k), byDay, total: Object.values(byDay).reduce((s, h) => s + h, 0) };
    });
    const cmp = (a: Row, b: Row) =>
      sort.col === 'logged' ? a.total - b.total : sort.col === 'key' ? a.issue.key.localeCompare(b.issue.key) : a.issue.summary.localeCompare(b.issue.summary, 'vi');
    return list.sort((a, b) => cmp(a, b) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, loggedKeys, myLogs, pinned, hidden, sort]);

  // Log phép tách khỏi nhóm dự án — hiện ở khối "Nghỉ phép" đầu bảng; nhóm dự án chỉ có giờ làm việc
  const leaveRows = rows.filter((r) => isLeaveIssue(r.issue.key));
  const groups: Group[] = useMemo(() => {
    const workRows = rows.filter((r) => !isLeaveIssue(r.issue.key));
    if (groupBy === 'none') return [{ id: 'all', label: '', rows: workRows }];
    const map = new Map<string, Row[]>();
    workRows.forEach((r) => {
      const id = groupBy === 'project' ? r.issue.project : r.issue.type;
      map.set(id, [...(map.get(id) || []), r]);
    });
    return [...map.entries()].map(([id, rs]) => ({
      id,
      label: groupBy === 'project' ? (
        <>
          <span className={erp.code}>{id}</span> - {projectOf(id).name}
        </>
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <TypeDot t={id as IssueType} /> {id}
        </span>
      ),
      rows: rs,
    }));
  }, [rows, groupBy]);

  // Trạng thái theo ô (issue × ngày)
  const statusAt = useMemo(() => {
    const m = new Map<string, TsStatus[]>();
    myLogs.forEach((w) => m.set(`${w.issue}|${w.date}`, [...(m.get(`${w.issue}|${w.date}`) || []), w.status]));
    return m;
  }, [myLogs]);
  const cellInfo = (keys: string[], d: string) => {
    const list = keys.flatMap((k) => statusAt.get(`${k}|${d}`) || []);
    return { st: worstStatus(list), mixed: new Set(list).size > 1, dim: !!focus && !list.includes(focus) };
  };
  const visibleKeys = new Set(rows.map((r) => r.issue.key));
  // Giờ log phép trong ô (các issue Nghỉ phép thuộc nhóm / dòng đó)
  const leaveIn = (keys: string[], d: string) => myLogs.filter((w) => w.date === d && isLeaveIssue(w.issue) && keys.includes(w.issue)).reduce((a, w) => a + w.hours, 0);
  // Ngày có phép đã duyệt mà giờ việc + phép > 8h ⇒ giờ việc (không phải log phép) bị gạch, không tính công
  const workLogH = (d: string) => myLogs.filter((w) => w.date === d && !isLeaveIssue(w.issue)).reduce((a, w) => a + w.hours, 0);
  const struckDay = (d: string) => isWorkday(d) && leaveH(d) > 0 && workLogH(d) + leaveH(d) > STD_HOURS;
  // Log phép không có đơn đã duyệt / chờ duyệt đỡ (đơn bị từ chối) ⇒ bị gạch, không tính công
  const backedH = (d: string) => Math.min(STD_HOURS, leavesOn(leaves, person, d).filter((l) => l.status !== 'rejected').reduce((a, l) => a + l.hours, 0));
  const invalidLeaveH = (d: string) => Math.max(0, leaveLogH(d) - backedH(d));
  const leaveStruckNote = (d: string) =>
    ` · ⛔ ${leavesOn(leaves, person, d).some((l) => l.status === 'rejected') ? 'Đơn phép bị từ chối' : 'Không có đơn phép'} — log phép bị gạch, không tính công`;
  const struckNote = (d: string) => ` · ⛔ Trùng phép ${fmtH(leaveH(d))}h đã duyệt — giờ làm việc bị gạch, chỉ tính tối đa ${fmtH(STD_HOURS - leaveH(d))}h`;
  const leaveNote = (keys: string[], d: string, h: number) => {
    const lv = leaveIn(keys, d);
    return lv ? (lv === h ? ' · log phép' : ` · gồm ${fmtH(lv)}h log phép`) : '';
  };
  const hoursBy = STATUS_ORDER.map((st) => ({ st, h: myLogs.filter((w) => w.status === st && visibleKeys.has(w.issue)).reduce((a, w) => a + w.hours, 0) }));
  // Dòng tổng cuối bảng = giờ log TASK (các dự án), không gồm log phép
  const taskRows = rows.filter((r) => !isLeaveIssue(r.issue.key));
  const dayTotal = (d: string, rs: Row[] = taskRows) => rs.reduce((s, r) => s + (r.byDay[d] || 0), 0);
  const grand = taskRows.reduce((s, r) => s + r.total, 0);
  // Giờ tính công theo ngày (các issue đang hiện): chỉ giờ Đã duyệt, chỉ ngày làm việc, tối đa 8h
  // Công/ngày = min(8h, giờ làm việc Đã duyệt + giờ phép của đơn đã duyệt); log vào issue Nghỉ phép không cộng lại (tránh tính 2 lần)
  const workApproved = (d: string, onlyVisible: boolean) =>
    myLogs.filter((w) => w.date === d && w.status === 'approved' && !isLeaveIssue(w.issue) && (!onlyVisible || visibleKeys.has(w.issue))).reduce((s, w) => s + w.hours, 0);
  const congSplit = (d: string, onlyVisible = true) => {
    if (!isWorkday(d)) return { lv: 0, wk: 0, c: 0 };
    const lv = Math.min(leaveH(d), STD_HOURS);
    const wk = Math.min(workApproved(d, onlyVisible), STD_HOURS - lv);
    return { lv, wk, c: lv + wk };
  };
  // Dòng "Giờ log tính công thực tế": chỉ giờ log Đã duyệt (mọi issue đang hiện, gồm log phép), ngày làm việc, tối đa 8h
  // (log phép chỉ tính tới đúng số giờ của đơn đã duyệt)
  const approvedLogVisible = (d: string) => {
    const ok = myLogs.filter((w) => w.date === d && w.status === 'approved' && visibleKeys.has(w.issue));
    const lv = ok.filter((w) => isLeaveIssue(w.issue)).reduce((s, w) => s + w.hours, 0);
    return ok.filter((w) => !isLeaveIssue(w.issue)).reduce((s, w) => s + w.hours, 0) + Math.min(lv, leaveH(d));
  };
  // Dòng "Giờ log task tính công": giờ task Đã duyệt, tối đa 8h − giờ phép đã duyệt (phần còn lại của ngày)
  const congDay = (d: string) => congSplit(d).wk;
  // Ngày thiếu giờ: tính trên mọi worklog của người đó (không phụ thuộc issue ẩn)
  const allDay = (d: string) => myLogs.filter((w) => w.date === d).reduce((s, w) => s + w.hours, 0);
  const pastWorkdays = days.filter((d) => d < today && isWorkday(d));
  // Giờ phép cũng phải log vào issue "Nghỉ phép" của dự án ⇒ ngày làm việc phải log đủ 8h (gồm log phép)
  const leaveH = (d: string) => approvedLeaveHours(leaves, person, d);
  const leaveLogH = (d: string) => myLogs.filter((w) => w.date === d && isLeaveIssue(w.issue)).reduce((s, w) => s + w.hours, 0);
  const required = (d: string) => (isWorkday(d) ? STD_HOURS : 0);
  // Giờ log hợp lệ = mọi giờ log trừ log phép không có đơn đỡ (đơn bị từ chối)
  const validDay = (d: string) => allDay(d) - invalidLeaveH(d);
  const shortDays = new Set<string>(pastWorkdays.filter((d) => validDay(d) < required(d)));
  // Đơn phép chạm kỳ đang xem
  const leaveReqs = leaves.filter((l) => l.user === person && l.from <= range.end && l.to >= range.start);
  const leaveApprovedH = days.reduce((s, d) => s + leaveH(d), 0);
  // Ô số tính trên toàn bộ worklog của kỳ — không phụ thuộc "Hiện issue" (chỉ là lọc hiển thị bảng)
  const loggedAll = myLogs.filter((w) => !isLeaveIssue(w.issue)).reduce((s, w) => s + w.hours, 0);
  const leaveLogAll = myLogs.filter((w) => isLeaveIssue(w.issue)).reduce((s, w) => s + w.hours, 0);
  // Giờ vượt chuẩn: phần trên 8h của ngày làm việc + toàn bộ giờ log ngày nghỉ (đến hôm nay)
  const overOf = (d: string, h: number) => Math.max(0, h - required(d));
  const overDays = days.filter((d) => d <= today && overOf(d, allDay(d)) > 0);
  const overHours = overDays.reduce((s, d) => s + overOf(d, allDay(d)), 0);
  // Giờ thực tế được tính công: chỉ giờ Đã duyệt, mỗi ngày làm việc tối đa 8h (cùng cách KPI công của hệ thống)
  // Công/ngày = min(8, giờ log đã duyệt — gồm log phép)
  const congDays = days.filter((d) => d <= today && isWorkday(d));
  const congWork = congDays.reduce((s, d) => s + congSplit(d, false).wk, 0);
  const congLeave = congDays.reduce((s, d) => s + congSplit(d, false).lv, 0);
  const congHours = congWork + congLeave;
  // Đối chiếu phép: mọi đơn phép (đã duyệt / chờ duyệt) đều có log phép đúng số giờ; đơn bị từ chối thì log phép phải xoá
  const clashDays = new Set<string>(days.filter((d) => d <= today && isWorkday(d) && leaveLogH(d) !== backedH(d)));
  const clashText = (d: string) => {
    const req = backedH(d), lg = leaveLogH(d);
    const rejected = leavesOn(leaves, person, d).some((l) => l.status === 'rejected');
    if (!req) return rejected ? `Đơn phép bị từ chối — log phép ${fmtH(lg)}h không được tính, cần xoá log phép và log giờ làm việc` : `Log phép ${fmtH(lg)}h nhưng không có đơn phép`;
    if (!lg) return `Có đơn phép ${fmtH(req)}h — chưa log phép vào dự án`;
    return `Đơn phép ${fmtH(req)}h — log phép ${fmtH(lg)}h (${lg < req ? 'thiếu' : 'thừa'} ${fmtH(Math.abs(req - lg))}h)`;
  };
  const periodStd = days.filter(isWorkday).length * STD_HOURS;

  // ---- Thao tác ----
  const toggleIssue = (k: string, on: boolean) => {
    setHidden((s) => {
      const n = new Set(s);
      on ? n.delete(k) : n.add(k);
      return n;
    });
    setPinned((s) => {
      const n = new Set(s);
      on && !loggedKeys.has(k) ? n.add(k) : n.delete(k);
      return n;
    });
  };
  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, k: string) =>
    setter((s) => {
      const n = new Set(s);
      n.has(k) ? n.delete(k) : n.add(k);
      return n;
    });
  const sortBy = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col ? ((-s.dir) as 1 | -1) : col === 'logged' ? -1 : 1 }));

  const exportExcel = () => {
    const head = ['Issue', 'Key', 'Dự án', 'Loại', 'Logged', ...days.map((d) => `${d.slice(8)}/${d.slice(5, 7)} ${WD_SHORT[weekdayOf(d)]}`)];
    const body = rows.map((r) => [r.issue.summary, r.issue.key, r.issue.project, r.issue.type, r.total, ...days.map((d) => r.byDay[d] || '')]);
    const leaveRow = ['Nghỉ phép (đã duyệt)', '', '', '', leaveApprovedH, ...days.map((d) => leaveH(d) || '')];
    const total = ['Tổng giờ log task (không gồm log phép)', '', '', '', grand, ...days.map((d) => dayTotal(d))];
    const cong = ['Giờ log task tính công (task đã duyệt, ≤ 8h − phép)', '', '', '', days.reduce((a, d) => a + congDay(d), 0), ...days.map((d) => (d > today || !isWorkday(d) ? '' : congDay(d)))];
    const ws = XLSX.utils.aoa_to_sheet([[`Timesheet ${personOf(person).name} · ${dmy(range.start)} – ${dmy(range.end)}`], [], head, leaveRow, ...body, total, cong]);
    ws['!cols'] = [{ wch: 40 }, { wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, ...days.map(() => ({ wch: 7 }))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Timesheet');
    const detail = myLogs
      .filter((w) => visibleKeys.has(w.issue))
      .sort((a, b) => a.date.localeCompare(b.date) || a.issue.localeCompare(b.issue))
      .map((w) => [dmy(w.date), w.issue, issueOf(w.issue).summary, issueOf(w.issue).project, w.hours, w.note, STATUS_META[w.status].label, w.by ? personOf(w.by).name : '', w.at ? dmy(w.at) : '', w.reason || '']);
    const ws2 = XLSX.utils.aoa_to_sheet([['Ngày', 'Key', 'Issue', 'Dự án', 'Giờ', 'Mô tả', 'Trạng thái', 'Người duyệt', 'Ngày xử lý', 'Lý do'], ...detail]);
    ws2['!cols'] = [{ wch: 11 }, { wch: 14 }, { wch: 36 }, { wch: 11 }, { wch: 6 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 11 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, ws2, 'Chi tiết worklog');
    const ws3 = XLSX.utils.aoa_to_sheet([
      ['Từ ngày', 'Đến ngày', 'Buổi', 'Giờ / ngày', 'Loại phép', 'Trạng thái', 'Người duyệt', 'Lý do'],
      ...leaveReqs.map((l) => [dmy(l.from), dmy(l.to), l.session ?? 'Cả ngày', l.hours, l.type, LEAVE_META[l.status].label, l.by ? personOf(l.by).name : '', l.reason]),
    ]);
    XLSX.utils.book_append_sheet(wb, ws3, 'Nghỉ phép');
    XLSX.writeFile(wb, `Timesheet_${person}_${range.start}_${range.end}.xlsx`);
  };

  // ---- Bố cục cột ----
  const W = mobile ? { issue: 180, key: 0, logged: 58 } : { issue: 300, key: 130, logged: 74 };
  const leftLogged = W.issue + W.key;
  const stickyBase = 'sticky z-[2] bg-inherit';
  const dayCls = (d: string) => {
    const off = isWeekend(d) || HOLIDAYS[d];
    return [
      'border-b border-[#ebecf0] text-center tabular-nums',
      off ? 'bg-[#eef1f6]' : '',
      d === today ? 'bg-[#e9f2ff]' : '',
      leaveH(d) >= STD_HOURS ? 'bg-orange-50/60' : '',
      showShort && shortDays.has(d) ? '!bg-rose-50' : '',
      showClash && clashDays.has(d) ? '!bg-amber-50' : '',
    ].join(' ');
  };

  const renderRow = (r: Row, indent: boolean) => (
      <tr key={r.issue.key} className="bg-white hover:bg-[#f4f5f7]">
        <td style={{ left: 0, width: W.issue, minWidth: W.issue, maxWidth: W.issue }} className={`${stickyBase} border-b border-[#ebecf0] px-3 py-1.5`}>
          <div className={`flex items-center gap-2 min-w-0 ${indent ? 'pl-4' : ''}`}>
            {isLeaveIssue(r.issue.key) ? <span className="w-2.5 shrink-0" /> : <TypeDot t={r.issue.type} />}
            <div className="min-w-0">
              {isLeaveIssue(r.issue.key) ? (
                <p className="truncate font-medium text-slate-700" title={`Log phép vào dự án ${projectOf(r.issue.project).name}`}>
                  Log phép vào dự án <span className={erp.code}>{r.issue.project}</span>
                </p>
              ) : (
                <p className="truncate text-[#0052cc]" title={r.issue.summary}>
                  {r.issue.summary}
                </p>
              )}
              {mobile && <p className="font-mono text-[10.5px] text-slate-500 truncate">{r.issue.key}</p>}
            </div>
          </div>
        </td>
        {!mobile && (
          <td style={{ left: W.issue, width: W.key, minWidth: W.key }} className={`${stickyBase} border-b border-[#ebecf0] px-2 py-1.5 font-mono text-[12px] text-[#0052cc]`}>
            {r.issue.key}
          </td>
        )}
        <td style={{ left: leftLogged, width: W.logged, minWidth: W.logged }} className={`${stickyBase} border-b border-[#ebecf0] border-r border-r-[#dfe1e6] px-3 py-1.5 text-right font-semibold text-[#172b4d] tabular-nums`}>
          {fmtH(r.total)}
        </td>
        {days.map((d) => {
          const h = r.byDay[d];
          const ci = cellInfo([r.issue.key], d);
          return (
            <td
              key={d}
              onClick={h ? (e) => openLogs(e, [r.issue.key], d, `${r.issue.key} — ${r.issue.summary}`, `i|${r.issue.key}|${d}`) : undefined}
              className={`${dayCls(d)} h-[34px] px-0.5 ${h ? 'cursor-pointer [&>span]:hover:ring-2 [&>span]:hover:ring-[#1f5fa8]/50' : ''} ${selCls(`i|${r.issue.key}|${d}`)}`}
              title={h && ci.st ? `${STATUS_META[ci.st].label}${ci.mixed ? ' (gộp nhiều trạng thái)' : ''}${leaveNote([r.issue.key], d, h)}${isLeaveIssue(r.issue.key) ? (invalidLeaveH(d) ? leaveStruckNote(d) : '') : struckDay(d) ? struckNote(d) : ''} — bấm để xem chi tiết` : undefined}
            >
              {h && ci.st ? <HourChip h={h} st={ci.st} mixed={ci.mixed} dim={ci.dim} struck={isLeaveIssue(r.issue.key) ? invalidLeaveH(d) > 0 : struckDay(d)} /> : ''}
            </td>
          );
        })}
      </tr>
  );

  const sortIcon = (c: SortCol) => (sort.col !== c ? <ArrowUpDown size={11} className="text-slate-400" /> : sort.dir > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />);
  // Khung lưới kiểu Jira (Tempo): tiêu đề nền trắng, kẻ ngang mảnh, cột T7 / CN tô xám xanh suốt chiều cao (anh Nam chốt 18/12/2026)
  const thBase = 'bg-white border-b-2 border-[#dfe1e6] font-semibold text-[#172b4d] text-[12px] whitespace-nowrap';

  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={['Timekeeping', 'Timesheet V3']}
        title="Timesheet V3 — xem log work theo issue"
        actions={
          !mobile && (
            <Btn icon={Download} onClick={exportExcel} disabled={!rows.length}>
              Xuất Excel
            </Btn>
          )
        }
        meta={[
          { label: 'Nhân sự', value: `${personOf(person).name} · ${personOf(person).division}` },
          { label: 'Kỳ', value: `${dmy(range.start)} – ${dmy(range.end)}` },
          { label: 'Giờ chuẩn cả kỳ', value: `${periodStd}h (${periodStd / STD_HOURS} ngày làm việc)` },
        ]}
      />

      <AnimatePresence>
        {leaveDay && <LeaveView key="leave" date={leaveDay} leaves={leavesOn(leaves, person, leaveDay)} logs={myLogs.filter((w) => w.date === leaveDay && isLeaveIssue(w.issue))} check={clashDays.has(leaveDay) ? clashText(leaveDay) : null} onClose={() => setLeaveDay(null)} />}

      </AnimatePresence>

      {/* Thanh lọc */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]">
        <span className="flex items-center gap-1.5 font-semibold text-[#1e3a5f] pr-3 border-r border-slate-200 whitespace-nowrap">
          <Filter size={13} className="text-[#1f5fa8]" />
          Lọc
        </span>
        <label className="flex items-center gap-1.5">
          <span className="text-slate-600">Nhân sự</span>
          <select className={`${erp.input} h-7 w-52`} value={person} onChange={(e) => setPersonId(e.target.value)} disabled={people.length < 2}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-600">Kỳ</span>
          <Segmented options={[{ key: 'week', label: 'Tuần' }, { key: 'month', label: 'Tháng' }]} value={mode} onChange={setMode} />
          <div className="inline-flex items-center border border-slate-300 rounded-[3px] bg-white h-7 overflow-hidden">
            <button type="button" onClick={() => shift(-1)} className="px-2 h-full hover:bg-slate-50 border-r border-slate-300 cursor-pointer text-slate-600" title="Kỳ trước">
              <ChevronLeft size={14} />
            </button>
            <span className="flex items-center gap-1.5 px-2.5 text-[12px] font-semibold text-[#1e3a5f] whitespace-nowrap tabular-nums">
              <CalendarDays size={13} className="text-[#1f5fa8]" />
              {dmy(range.start)} – {dmy(range.end)}
            </span>
            <button type="button" onClick={() => shift(1)} className="px-2 h-full hover:bg-slate-50 border-l border-slate-300 cursor-pointer text-slate-600" title="Kỳ sau">
              <ChevronRight size={14} />
            </button>
          </div>
          <Btn className="!h-7 !px-2.5" onClick={() => setAnchor(today)}>
            Hôm nay
          </Btn>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 border border-slate-300 rounded-[3px] bg-white text-[12px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ListChecks size={13} className="text-[#1f5fa8]" /> Hiện issue
            <span className="min-w-5 px-1 rounded-[3px] bg-[#1f5fa8] text-white text-[11px] font-bold tabular-nums text-center">{rows.length}</span>
            <ChevronDown size={12} />
          </button>
          {pickerOpen && <IssuePicker issues={available} isVisible={isVisible} loggedKeys={loggedKeys} onToggle={toggleIssue} onClose={() => setPickerOpen(false)} />}
        </div>
        <label className="flex items-center gap-1.5">
          <span className="text-slate-600 flex items-center gap-1">
            <Layers size={13} className="text-[#1f5fa8]" /> Nhóm theo
          </span>
          <select className={`${erp.input} h-7 w-36`} value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="none">Issue</option>
            <option value="project">Dự án</option>
            <option value="type">Loại issue</option>
          </select>
        </label>
        <label className="ml-auto flex items-center gap-1.5 pl-3 border-l border-dashed border-slate-300">
          <span className="text-[11px] text-slate-400 italic">Vai trò (thử)</span>
          <select className={`${erp.input} h-7 w-32`} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Ô số */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Tổng giờ log task" value={<>{fmtH(loggedAll)}<span className="ml-1 text-[12px] font-semibold text-slate-500">giờ</span></>} sub={`Không gồm ${fmtH(leaveLogAll)}h log phép${overHours ? ` · vượt chuẩn ${fmtH(overHours)}h` : ''}`} />
        <KpiBox label="Số công" value={<>{fmtH(congHours / STD_HOURS)}<span className="ml-1 text-[12px] font-semibold text-slate-500">công</span></>} sub={`${fmtH(congHours)}h = ${fmtH(congWork)}h đã duyệt + ${fmtH(congLeave)}h phép`} />
        <KpiBox
          label="Số request phép"
          value={<>{leaveReqs.length}<span className="ml-1 text-[12px] font-semibold text-slate-500">request</span></>}
          tone={clashDays.size ? 'bad' : 'neutral'}
          badge={showClash ? 'Đang tô' : undefined}
          onClick={clashDays.size ? () => setShowClash((v) => !v) : undefined}
          active={showClash}
          sub={
            clashDays.size
              ? `${clashDays.size} ngày phép cần xử lý · bấm để tô`
              : `${fmtH(leaveApprovedH / STD_HOURS)} ngày duyệt · ${leaveReqs.filter((l) => l.status === 'pending').length} chờ · ${leaveReqs.filter((l) => l.status === 'rejected').length} từ chối`
          }
        />
        <KpiBox
          label="Ngày thiếu giờ"
          value={<>{shortDays.size}<span className="ml-1 text-[12px] font-semibold text-slate-500">ngày</span></>}
          tone={shortDays.size ? 'bad' : 'good'}
          badge={showShort ? 'Đang tô' : undefined}
          onClick={() => setShowShort((s) => !s)}
          active={showShort}
          sub={shortDays.size ? `${[...shortDays].map((d) => `${d.slice(8)}/${d.slice(5, 7)}`).join(', ')} · bấm để tô` : 'Đủ giờ mọi ngày làm việc'}
        />
        <KpiBox label="Số issue có log" value={<>{loggedKeys.size}<span className="ml-1 text-[12px] font-semibold text-slate-500">issue</span></>} sub={`${new Set(myLogs.map((w) => issueOf(w.issue).project)).size} dự án`} />
      </div>

      <Panel
        title="Bảng log work theo ngày"
        icon={Clock}
        actions={
          groupBy !== 'none' &&
          groups.length > 0 && (
            <Btn
              className="!h-7 !px-2.5 text-[11.5px]"
              icon={groups.every((g) => expanded.has(g.id)) ? ChevronRight : ChevronDown}
              onClick={() => setExpanded(groups.every((g) => expanded.has(g.id)) ? new Set() : new Set(groups.map((g) => g.id)))}
            >
              {groups.every((g) => expanded.has(g.id)) ? 'Thu gọn tất cả' : 'Mở tất cả'}
            </Btn>
          )
        }
        noPad
        footer={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-[2px] bg-[#eef1f6] border border-[#dfe1e6]" /> T7, CN, ngày lễ
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-[2px] bg-[#e9f2ff] border border-[#b3d4ff]" /> Hôm nay
            </span>
            <span className="flex items-center gap-1">
              <span className={`inline-flex items-center gap-0.5 px-1 rounded-[4px] text-[10px] font-semibold ${LEAVE_META.approved.cell}`}>
                8
              </span>
              Đơn phép đã duyệt (nét đứt: chờ duyệt, xám: bị từ chối — không có hiệu lực)
            </span>
            <span className="flex items-center gap-1">
              <span className="line-through decoration-2 decoration-slate-500 text-slate-500 font-semibold">8</span>
              Giờ bị gạch, không tính công (việc trùng ngày phép / log phép của đơn bị từ chối)
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-[2px] bg-white ring-2 ring-amber-400" /> Phép cần xử lý (log phép ≠ giờ đơn, hoặc đơn bị từ chối mà còn log phép)
            </span>
            <span className="text-rose-600 font-semibold">Số đỏ ở dòng Tổng giờ log task: task + log phép hợp lệ &lt; {STD_HOURS}h</span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" /> Ô gộp nhiều trạng thái (tô theo trạng thái cần xử lý trước)
            </span>
            <span>Bấm ô có giờ để xem chi tiết worklog.</span>
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-[#f3f6fa]" data-testid="status-legend">
          <span className="text-[12px] font-semibold text-slate-600 mr-1">Trạng thái duyệt:</span>
          {hoursBy.map(({ st, h }) => (
            <button
              key={st}
              type="button"
              title={`${STATUS_META[st].hint}. Bấm để làm nổi các ô trạng thái này.`}
              onClick={() => setFocus(focus === st ? null : st)}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[3px] border text-[12px] cursor-pointer transition ${STATUS_META[st].tag} ${
                focus === st ? 'ring-2 ring-offset-1 ring-[#1f5fa8] font-semibold' : focus ? 'opacity-50 hover:opacity-100' : 'hover:border-slate-400'
              }`}
            >
              <span className={`w-3.5 h-3.5 rounded-[2px] ${STATUS_META[st].cell}`} />
              {STATUS_META[st].label}
              <b className="tabular-nums">{fmtH(h)}h</b>
            </button>
          ))}
          {focus && (
            <button type="button" onClick={() => setFocus(null)} className="text-[12px] text-[#1f5fa8] font-semibold hover:underline cursor-pointer">
              Bỏ làm nổi
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0 text-[12px] text-[#172b4d] tabular-nums min-w-full">
            <thead>
              <tr className="bg-white">
                <th style={{ left: 0, width: W.issue, minWidth: W.issue }} className={`${thBase} ${stickyBase} px-3 py-2 text-left`}>
                  <button type="button" onClick={() => sortBy('issue')} className="flex items-center gap-1 cursor-pointer">
                    {groupBy === 'project' ? 'Mã dự án - Tên dự án' : groupBy === 'type' ? 'Loại issue / Issue' : 'Issue'} {sortIcon('issue')}
                  </button>
                </th>
                {!mobile && (
                  <th style={{ left: W.issue, width: W.key, minWidth: W.key }} className={`${thBase} ${stickyBase} px-2 text-left`}>
                    <button type="button" onClick={() => sortBy('key')} className="flex items-center gap-1 cursor-pointer">
                      Key {sortIcon('key')}
                    </button>
                  </th>
                )}
                <th style={{ left: leftLogged, width: W.logged, minWidth: W.logged }} className={`${thBase} ${stickyBase} border-r border-r-[#dfe1e6] px-3`}>
                  <button type="button" onClick={() => sortBy('logged')} className="ml-auto flex items-center gap-1 cursor-pointer">
                    Logged {sortIcon('logged')}
                  </button>
                </th>
                {days.map((d) => (
                  <th
                    key={d}
                    title={HOLIDAYS[d] || undefined}
                    className={`${thBase} min-w-[44px] w-[44px] py-1 text-center leading-tight ${isWeekend(d) || HOLIDAYS[d] ? '!bg-[#eef1f6] text-[#6b778c]' : ''} ${d === today ? '!bg-[#e9f2ff] text-[#0052cc]' : ''}`}
                  >
                    <div className="text-[12px] font-bold">{d.slice(8)}</div>
                    <div className="text-[10px] font-semibold uppercase text-[#6b778c]">{HOLIDAYS[d] ? 'Lễ' : WD_SHORT[weekdayOf(d)]}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(leaveReqs.length > 0 || clashDays.size > 0) && (
                <tr className="bg-white hover:bg-orange-50/40">
                  <td colSpan={mobile ? 1 : 2} style={{ left: 0 }} className={`${stickyBase} border-b border-[#ebecf0] px-3 py-1.5 font-bold text-orange-700`}>
                    <span className="flex items-center gap-1.5">
                      Nghỉ phép — đơn phép
                      <span className="text-[11px] font-normal text-slate-500">({leaveReqs.length} đơn)</span>
                    </span>
                  </td>
                  <td style={{ left: leftLogged }} className={`${stickyBase} border-b border-[#ebecf0] border-r border-r-[#dfe1e6] px-3 text-right font-bold text-orange-700`} title="Giờ phép đã duyệt trong kỳ">
                    {fmtH(leaveApprovedH)}
                  </td>
                  {days.map((d) => {
                    const ls = leavesOn(leaves, person, d);
                    const st = ls.find((l) => l.status === 'approved') ? 'approved' : ls.find((l) => l.status === 'pending') ? 'pending' : ls.length ? 'rejected' : null;
                    const h = Math.min(STD_HOURS, ls.filter((l) => l.status === st).reduce((a, l) => a + l.hours, 0));
                    const gap = clashDays.has(d);
                    const tip = [
                      ...ls.map((l) => `${l.type} ${fmtH(l.hours)}h — ${LEAVE_META[l.status].label}`),
                      gap ? `⚠ ${clashText(d)}` : st === 'approved' ? `✓ Đã log phép ${fmtH(leaveLogH(d))}h vào dự án` : '',
                    ].filter(Boolean).join('\n');
                    return (
                      <td
                        key={d}
                        onClick={st || gap ? () => setLeaveDay(d) : undefined}
                        className={`${dayCls(d)} h-[34px] px-0.5 ${st || gap ? 'cursor-pointer [&>span]:hover:ring-2 [&>span]:hover:ring-orange-300' : ''}`}
                        title={tip ? `${tip}\n— bấm để xem chi tiết` : undefined}
                      >
                        {(st || gap) && (
                          <span
                            className={`relative inline-flex items-center justify-center min-w-[30px] h-[22px] px-1.5 rounded-[6px] text-[12px] font-semibold tabular-nums ${st ? LEAVE_META[st].cell : 'bg-white text-amber-600 border border-dashed border-amber-400'} ${gap ? 'ring-2 ring-amber-400' : ''} ${st === 'rejected' ? 'line-through decoration-slate-400' : ''}`}
                          >
                            {st ? fmtH(h) : '—'}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              )}
              {leaveRows.map((r) => renderRow(r, true))}
              {(leaveReqs.length > 0 || leaveRows.length > 0) && (
                <tr aria-hidden>
                  <td colSpan={days.length + (mobile ? 2 : 3)} className="h-1.5 p-0 bg-[#f4f5f7] border-b border-[#dfe1e6]" />
                </tr>
              )}
              {rows.length === 0 && (
                <tr className="bg-white">
                  <td colSpan={days.length + (mobile ? 2 : 3)} className="px-3 py-8 text-center text-slate-500">
                    Không có worklog trong kỳ.
                  </td>
                </tr>
              )}
              {groups.map((g) =>
                groupBy === 'none' ? (
                  g.rows.map((r) => renderRow(r, false))
                ) : (
                  <React.Fragment key={g.id}>
                    <tr className="bg-white hover:bg-[#f4f5f7] font-bold text-[#0052cc]">
                      <td
                        colSpan={mobile ? 1 : 2}
                        style={{ left: 0, minWidth: leftLogged }}
                        className={`${stickyBase} border-b border-[#ebecf0] px-3 py-1.5 cursor-pointer select-none`}
                        onClick={() => toggleSet(setExpanded, g.id)}
                      >
                        <span className="flex items-center gap-1.5">
                          {expanded.has(g.id) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          {g.label}
                          <span className="text-[11px] font-normal text-slate-500">({g.rows.length})</span>
                        </span>
                      </td>
                      <td style={{ left: leftLogged }} className={`${stickyBase} border-b border-[#ebecf0] border-r border-r-[#dfe1e6] px-3 text-right text-[#172b4d]`}>
                        {fmtH(g.rows.reduce((s, r) => s + r.total, 0))}
                      </td>
                      {days.map((d) => {
                        const h = dayTotal(d, g.rows);
                        const keys = g.rows.map((r) => r.issue.key);
                        const ci = cellInfo(keys, d);
                        return (
                          <td key={d} onClick={h ? (e) => openLogs(e, keys, d, groupBy === 'project' ? `${g.id} — ${projectOf(g.id).name}` : g.id, `g|${g.id}|${d}`) : undefined} className={`${dayCls(d)} h-[34px] px-0.5 ${h ? 'cursor-pointer [&>span]:hover:ring-2 [&>span]:hover:ring-[#1f5fa8]/50' : ''} ${selCls(`g|${g.id}|${d}`)}`} title={h && ci.st ? `${STATUS_META[ci.st].label}${ci.mixed ? ' (gộp nhiều trạng thái)' : ''}${leaveNote(keys, d, h)}${struckDay(d) && leaveIn(keys, d) < h ? struckNote(d) : ''}${invalidLeaveH(d) && leaveIn(keys, d) ? leaveStruckNote(d) : ''}` : undefined}>
                            {h && ci.st ? <HourChip h={h} st={ci.st} mixed={ci.mixed} dim={ci.dim} leave={leaveIn(keys, d) > 0} struck={(struckDay(d) && leaveIn(keys, d) === 0) || (invalidLeaveH(d) > 0 && leaveIn(keys, d) === h)} /> : ''}
                          </td>
                        );
                      })}
                    </tr>
                    {expanded.has(g.id) && g.rows.map((r) => renderRow(r, true))}
                  </React.Fragment>
                ),
              )}
            </tbody>
            <tfoot>
              <tr className="bg-white font-bold text-[#172b4d]">
                <td colSpan={mobile ? 1 : 2} style={{ left: 0 }} className={`${stickyBase} border-t-2 border-t-[#dfe1e6] px-3 py-2.5`}>
                  Tổng giờ log task
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">(không gồm log phép)</span>
                </td>
                <td style={{ left: leftLogged }} className={`${stickyBase} border-t-2 border-t-[#dfe1e6] border-r border-r-[#dfe1e6] px-3 text-right`}>
                  {fmtH(grand)}
                </td>
                {days.map((d) => {
                  const h = dayTotal(d);
                  // Đủ giờ = task + log phép hợp lệ ≥ 8h
                  const lvOk = leaveLogH(d) - invalidLeaveH(d);
                  const short = d < today && isWorkday(d) && h + lvOk < required(d);
                  const over = isWorkday(d) ? Math.max(0, h + lvOk - required(d)) : 0;
                  const tip = short
                    ? `Task ${fmtH(h)}h + phép ${fmtH(lvOk)}h — thiếu ${fmtH(required(d) - h - lvOk)}h${clashDays.has(d) ? ` — ${clashText(d)}` : ''}`
                    : over
                      ? `Task ${fmtH(h)}h + phép ${fmtH(lvOk)}h — vượt ${fmtH(over)}h`
                      : h && !isWorkday(d)
                        ? 'Log vào ngày nghỉ — không tính vào giờ chuẩn / tỷ lệ log'
                        : lvOk
                          ? `Task ${fmtH(h)}h + phép ${fmtH(lvOk)}h = ${fmtH(h + lvOk)}h — đủ giờ`
                          : undefined;
                  return (
                    <td
                      key={d}
                      onClick={h ? (e) => openLogs(e, rows.map((x) => x.issue.key), d, 'Tất cả issue đang hiện', `t|${d}`) : undefined}
                      className={`${dayCls(d)} !border-b-0 border-t-2 !border-t-[#dfe1e6] py-2.5 ${short ? 'text-rose-600' : ''} ${h ? 'cursor-pointer hover:underline' : ''} ${selCls(`t|${d}`)}`}
                      title={tip}
                    >
                      {fmtH(h)}
                    </td>
                  );
                })}
              </tr>
              <tr className="bg-white font-bold text-[#172b4d]">
                <td colSpan={mobile ? 1 : 2} style={{ left: 0 }} className={`${stickyBase} border-t border-[#ebecf0] px-3 py-2.5 text-emerald-800`}>
                  <span title={`Chỉ giờ task Đã duyệt, chỉ ngày làm việc, tối đa ${STD_HOURS}h − giờ phép đã duyệt của ngày. Chờ duyệt / Chưa nộp / Từ chối / BLOCK, giờ vượt và giờ log ngày nghỉ không tính. Số công = dòng này + giờ phép đã duyệt.`}>
                    Giờ log task tính công
                    <span className="ml-1.5 text-[11px] font-normal text-emerald-700/80">(task đã duyệt, ≤ {STD_HOURS}h − phép)</span>
                  </span>
                </td>
                <td style={{ left: leftLogged }} className={`${stickyBase} border-t border-[#ebecf0] border-r border-r-[#dfe1e6] px-3 text-right text-emerald-700`}>
                  {fmtH(days.reduce((a, d) => a + congDay(d), 0))}
                </td>
                {days.map((d) => {
                  const log = dayTotal(d);
                  const c = congDay(d);
                  const off = !isWorkday(d);
                  const appr = workApproved(d, true);
                  const tip = off
                    ? log ? 'Log vào ngày nghỉ — không tính công' : undefined
                    : [
                        `Tính ${fmtH(c)}h / log task ${fmtH(log)}h`,
                        log > appr ? `Chưa tính ${fmtH(log - appr)}h: chưa duyệt / bị từ chối / BLOCK` : '',
                        appr > c ? `Không tính ${fmtH(appr - c)}h: vượt ${fmtH(STD_HOURS - leaveH(d))}h còn lại sau phép` : '',
                        leaveH(d) ? `Phép đã duyệt ${fmtH(leaveH(d))}h — tính ở thẻ Số công` : '',
                      ].filter(Boolean).join('\n');
                  return (
                    <td key={d} className={`${dayCls(d)} !border-b-0 border-t !border-t-[#ebecf0] py-2.5 ${c ? 'text-emerald-700' : 'text-slate-300 font-medium'}`} title={tip}>
                      {d > today || off ? '' : leaveH(d) >= STD_HOURS && !log ? <span className="text-[11px] font-semibold text-orange-500" title="Nghỉ phép cả ngày — tính ở thẻ Số công">Phép</span> : fmtH(c)}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
      {dialog && (
        <WorklogPanel
          {...dialog}
          user={personOf(person).name}
          logs={myLogs.filter((w) => dialog.keys.includes(w.issue) && w.date === dialog.date).sort((a, b) => a.issue.localeCompare(b.issue))}
          onClose={() => setDialog(null)}
        />
      )}
    </ErpPage>
  );
};

// ==========================================================================
// Chọn issue hiển thị
// ==========================================================================
const IssuePicker: React.FC<{
  issues: TsIssue[];
  isVisible: (k: string) => boolean;
  loggedKeys: Set<string>;
  onToggle: (k: string, on: boolean) => void;
  onClose: () => void;
}> = ({ issues, isVisible, loggedKeys, onToggle, onClose }) => {
  const [q, setQ] = useState('');
  const list = issues.filter((i) => `${i.key} ${i.summary}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="fixed inset-0 z-[40]" onClick={onClose} />
      <div className="absolute left-0 top-8 z-[41] w-[380px] max-w-[90vw] bg-white border border-slate-300 rounded-[4px] shadow-lg overflow-hidden">
        <div className="p-2 border-b border-slate-200 bg-[#f3f6fa]">
          <div className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm key hoặc tên issue" className={`${erp.inputFull} h-7 pl-7`} />
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {PROJECTS.filter((p) => list.some((i) => i.project === p.code)).map((p) => (
            <div key={p.code}>
              <p className="px-3 pt-1.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#1e3a5f]">
                {p.code} · {p.name}
              </p>
              {list
                .filter((i) => i.project === p.code)
                .map((i) => (
                  <label key={i.key} className="flex items-center gap-2 px-3 py-1.5 hover:bg-[#eaf2fc] cursor-pointer">
                    <input type="checkbox" checked={isVisible(i.key)} onChange={(e) => onToggle(i.key, e.target.checked)} className="accent-[#1f5fa8] w-3.5 h-3.5" />
                    <TypeDot t={i.type} />
                    <span className="truncate flex-1 text-[12px]">{i.summary}</span>
                    <span className="font-mono text-[11px] text-slate-500">{i.key}</span>
                    {loggedKeys.has(i.key) && <span title="Có log trong kỳ" className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                  </label>
                ))}
            </div>
          ))}
          {!list.length && <p className="px-3 py-4 text-center text-[12px] text-slate-500">Không có issue phù hợp</p>}
        </div>
        <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-500">Issue thuộc dự án nhân sự đang xem là thành viên và hoạt động nội bộ. Chấm xanh = có log trong kỳ.</div>
      </div>
    </>
  );
};

// ==========================================================================
// Popup xem worklog (chỉ xem)
// ==========================================================================
const LeaveView: React.FC<{ date: string; leaves: TsLeave[]; logs: TsWorklog[]; check: string | null; onClose: () => void }> = ({ date, leaves, logs, check, onClose }) => (
  <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40" />
    <motion.div
      initial={{ scale: 0.97, opacity: 0, y: 12 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      exit={{ scale: 0.97, opacity: 0, y: 12 }}
      className="relative z-10 w-full max-w-lg bg-white border border-slate-300 rounded-[4px] shadow-xl overflow-hidden flex flex-col max-h-[90vh] text-[12.5px]"
    >
      <header className="shrink-0 flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white">
        <h3 className="text-[13px] font-bold flex items-center gap-2 min-w-0 truncate">
          <Plane size={14} />
          Nghỉ phép · {dmy(date)}
        </h3>
        <button type="button" onClick={onClose} className="text-white/80 hover:text-white cursor-pointer">
          <X size={16} />
        </button>
      </header>
      <div className="p-4 space-y-2 overflow-y-auto">
        {leaves.map((l) => (
          <table key={l.id} className={erp.table}>
            <tbody>
              {[
                ['Loại phép', l.type],
                ['Thời gian', l.from === l.to ? `${dmy(l.from)}${l.session ? ` · buổi ${l.session}` : ''}` : `${dmy(l.from)} – ${dmy(l.to)}`],
                ['Số giờ / ngày', `${fmtH(l.hours)}h${l.hours < STD_HOURS ? ' (nửa ngày)' : ' (cả ngày)'}`],
                ['Trạng thái', <Tag cls={LEAVE_META[l.status].tag}>{LEAVE_META[l.status].label}</Tag>],
                ['Người duyệt', l.by ? personOf(l.by).name : '—'],
                ['Lý do', l.reason],
              ].map(([k, v]) => (
                <tr key={String(k)}>
                  <th className="w-36 bg-[#f3f6fa] border border-slate-200 px-3 py-1.5 text-left font-medium text-slate-600">{k}</th>
                  <td className={erp.td}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
        {leaves.length === 0 && <p className="text-slate-600">Không có đơn nghỉ phép ngày này.</p>}
        <div className={`rounded-[3px] border px-3 py-2 ${check ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <p className={`font-semibold flex items-center gap-1.5 ${check ? 'text-amber-700' : 'text-emerald-700'}`}>
            {check ? <TriangleAlert size={13} /> : null}
            {check ?? (leaves.some((l) => l.status === 'approved') ? 'Log phép khớp với đơn phép đã duyệt' : 'Đã log phép — đơn đang chờ duyệt, chưa tính công')}
          </p>
          <p className="mt-1 text-[12px] text-slate-600">
            Log phép vào dự án:{' '}
            {logs.length
              ? logs.map((w) => `${w.issue} · ${fmtH(w.hours)}h (${STATUS_META[w.status].label})`).join('; ')
              : 'chưa có'}
          </p>
        </div>
        <p className="text-[11.5px] text-slate-500">Mọi đơn phép đều log giờ phép vào issue "Nghỉ phép" của dự án đang làm, đúng số giờ của đơn. Đơn bị từ chối thì log phép bị gạch, không tính công.</p>
      </div>
      <footer className="shrink-0 flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
        <Btn onClick={onClose}>Đóng</Btn>
      </footer>
    </motion.div>
  </div>
);

/** Khung worklog kiểu Jira / Tempo: hiện ngay dưới (hoặc trên) ô vừa bấm, liệt kê từng task đã log trong ngày. Chỉ xem. */
const WorklogPanel: React.FC<{ title: string; date: string; user: string; logs: TsWorklog[]; top: number; bottom: number; x: number; onClose: () => void }> = ({
  title,
  date,
  user,
  logs,
  top,
  bottom,
  x,
  onClose,
}) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const vw = typeof window === 'undefined' ? 1200 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const width = Math.min(1080, vw - 32);
  const left = Math.max(16, Math.min(x - width / 2, vw - width - 16));
  // Đủ chỗ phía dưới ô ⇒ mở xuống; không thì mở lên trên ô
  const down = vh - bottom > Math.min(380, 120 + logs.length * 52);
  const total = logs.reduce((s, w) => s + w.hours, 0);
  const notes = [...new Map<TsStatus, TsWorklog>(logs.filter((w) => w.by || w.reason).map((w) => [w.status, w])).values()];
  return (
    <>
      <div className="fixed inset-0 z-[110]" onClick={onClose} />
      <div
        role="dialog"
        aria-label={`Worklog ${dmy(date)}`}
        className="fixed z-[111] bg-white border border-[#dfe1e6] rounded-[4px] shadow-[0_8px_24px_rgba(9,30,66,0.25)] flex flex-col text-[12.5px] text-[#172b4d]"
        style={{ left, width, ...(down ? { top: bottom + 6, maxHeight: vh - bottom - 22 } : { bottom: vh - top + 6, maxHeight: top - 22 }) }}
        data-testid="ts3-log-panel"
      >
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 border-b border-[#ebecf0]">
          <p className="min-w-0 truncate">
            <b>{dmy(date)}</b>
            <span className="text-[#6b778c]"> · {title} · </span>
            <b>{logs.length}</b> task · <b>{fmtH(total)}h</b>
          </p>
          <button type="button" onClick={onClose} title="Đóng (Esc)" className="text-[#6b778c] hover:text-[#172b4d] cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-auto min-h-0">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-[12px] text-[#172b4d]">
                {['Ngày', 'Người log', 'Issue', 'Mô tả công việc', 'Giờ', 'Trạng thái'].map((h, i) => (
                  <th key={h} className={`sticky top-0 bg-white px-3 py-2 font-semibold border-b-2 border-[#dfe1e6] whitespace-nowrap ${i === 4 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.map((w) => {
                const iss = issueOf(w.issue);
                return (
                  <tr key={w.id} className="hover:bg-[#f4f5f7]" data-testid="ts3-log-row">
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] whitespace-nowrap">{dmy(w.date)}</td>
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] whitespace-nowrap text-[#0052cc]">{user}</td>
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] min-w-[220px]">
                      <span className="inline-flex items-center gap-1.5 max-w-full px-2 py-1 border border-[#dfe1e6] rounded-[3px] bg-white">
                        <TypeDot t={iss.type} />
                        <b className="font-mono text-[12px] text-[#0052cc] whitespace-nowrap">{w.issue}:</b>
                        <span className="truncate">{iss.summary}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] text-[#0052cc]">{w.note}</td>
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] text-right font-semibold tabular-nums whitespace-nowrap">{fmtH(w.hours)}h</td>
                    <td className="px-3 py-2.5 border-b border-[#ebecf0] whitespace-nowrap">
                      <Tag cls={STATUS_META[w.status].tag}>{STATUS_META[w.status].label}</Tag>
                    </td>
                  </tr>
                );
              })}
              {!logs.length && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[#6b778c]">
                    Không có worklog.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {notes.length > 0 && (
            <div className="px-4 py-2 space-y-1 text-[12px]">
              {notes.map((w) => (
                <p key={w.status} className="text-[#6b778c]">
                  <b className="text-[#172b4d]">{STATUS_META[w.status].label}</b> — {STATUS_META[w.status].hint}
                  {w.by && <> · Người xử lý: {personOf(w.by).name}</>}
                  {w.at && <> · {dmy(w.at)}</>}
                  {w.reason && <> · Lý do: {w.reason}</>}
                </p>
              ))}
            </div>
          )}
        </div>
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t border-[#ebecf0]">
          <span className="text-[12px] text-[#6b778c]">
            Tổng <b className="text-[#172b4d] tabular-nums">{fmtH(total)}h</b> · chỉ xem
          </span>
          <Btn onClick={onClose} data-testid="ts3-log-close">
            Đóng
          </Btn>
        </div>
      </div>
    </>
  );
};
