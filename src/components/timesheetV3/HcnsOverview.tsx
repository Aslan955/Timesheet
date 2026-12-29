/**
 * Timesheet V3 › tab "Tổng quan nhân sự" — vai trò HCNS (22/12/2026); trưởng khối xem cùng tab nhưng chỉ khối mình (onlyDivision, 25/12/2026);
 * PM chỉ người có giờ log trong dự án mình quản lý (pm, 27/12/2026): lọc theo dự án thay cho khối, tên dự án của PM khác ghi "Dự án khác".
 * Mỗi nhân viên toàn công ty 1 dòng trong kỳ đang chọn: số dự án, giờ log task, phép, số công, ngày thiếu giờ,
 * giờ theo trạng thái duyệt, phép cần xử lý. Ô số phía trên bấm được để lọc. Bấm 1 dòng ⇒ popup lưới chi tiết của người đó.
 * Số liệu dùng summarizePerson (tsV3Data.ts) — cùng cách tính với lưới chi tiết.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Download, Filter, Search, TimerOff, Users, X } from 'lucide-react';
import { AttModal } from '../AttendanceLateReport';
import { Btn, KpiBox, Panel, Tag, erp } from '../erp/Erp';
import { TablePager, usePaging } from '../erp/Paging';
import { PmApprovals } from './PmApprovals';
import { LateItem, LateKind, PersonSummary, STAFFING, STAFFING_HINT, STATUS_META, STATUS_ORDER, STD_HOURS, TsLeave, TsPerson, TsWorklog, daysBetween, dmy, issueOf, overdueByUser, personOf, pmAt, projectOf, summarizePerson } from './tsV3Data';

const fmtH = (h: number) => (Math.round(h * 100) / 100).toLocaleString('en-US');
const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

type Issue = 'short' | 'rejected' | 'leave' | 'overdue' | 'nolog';
type SortCol = 'name' | 'division' | 'taskH' | 'congWork' | 'cong' | 'short';
interface Row { p: TsPerson; s: PersonSummary; cong: number; od: LateItem[] }

/** Hai loại quá hạn trong cột "Quá hạn" — cùng màu với tab Report muộn. */
const OD: Record<LateKind, { label: string; short: string; unit: string; cls: string }> = {
  submit: { label: 'Quá hạn submit', short: 'Submit', unit: 'ngày', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  approve: { label: 'Quá hạn duyệt', short: 'Duyệt', unit: 'tuần', cls: 'bg-violet-50 text-violet-700 border-violet-300' },
};
const odOf = (r: Row, k: LateKind) => r.od.filter((x) => x.kind === k);
const odPeriod = (x: LateItem) => (x.from === x.to ? dmy(x.from) : `${dm(x.from)} – ${dmy(x.to)}`);

const ISSUE_LABEL: Record<Issue, string> = {
  short: 'Thiếu giờ',
  rejected: 'Bị từ chối',
  leave: 'Phép cần xử lý',
  overdue: 'Quá hạn',
  nolog: 'Chưa log',
};

export const HcnsOverview: React.FC<{
  people: TsPerson[];
  logs: TsWorklog[];
  leaves: TsLeave[];
  days: string[];
  today: string;
  /** Bộ chọn kỳ dùng chung với tab chi tiết */
  period: React.ReactNode;
  onOpen: (user: string) => void;
  onlyDivision?: string;
  /** PM đang xem: chỉ thấy tên dự án mình quản lý và khoản quá hạn duyệt của chính mình */
  pm?: string;
  /** Chuyển kỳ đang xem tới ngày này (bấm Lọc danh sách ở khung Việc duyệt của tôi) */
  onGoto: (date: string) => void;
}> = ({ people, logs, leaves, days, today, period, onOpen, onlyDivision, pm, onGoto }) => {
  const [picked, setPicked] = useState<{ label: string; users: string[] } | null>(null); // lọc theo 1 dòng của khung Việc duyệt của tôi
  const [project, setProject] = useState('');
  const [division, setDivision] = useState('');
  const [q, setQ] = useState('');
  const [odUser, setOdUser] = useState<string | null>(null); // popup chi tiết quá hạn
  const [issue, setIssue] = useState<Issue | null>(null);
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: 'division', dir: 1 });

  const byUser = useMemo(() => {
    const m = new Map<string, TsWorklog[]>();
    logs.forEach((w) => m.set(w.user, [...(m.get(w.user) || []), w]));
    return m;
  }, [logs]);
  const overdue = useMemo(() => overdueByUser(logs, leaves, days), [logs, leaves, days]);
  const all: Row[] = useMemo(
    () =>
      people.map((p) => {
        const s = summarizePerson(byUser.get(p.id) || [], leaves, p.id, days, today);
        return { p, s, cong: s.cong / STD_HOURS, od: (overdue.get(p.id) || []).filter((x) => !pm || x.kind === 'submit' || x.who === pm) };
      }),
    [people, byUser, leaves, days, today, overdue, pm],
  );
  // PM: dự án mình quản lý có giờ log trong kỳ
  const inPm = (w: TsWorklog) => w.date >= days[0] && w.date <= days[days.length - 1] && pmAt(issueOf(w.issue).project, w.date) === pm;
  const pmProjects = useMemo(() => (pm ? [...new Set<string>(logs.filter(inPm).map((w) => issueOf(w.issue).project))].sort() : []), [logs, days, pm]);
  const projectSel = pmProjects.includes(project) ? project : '';
  const divisions = [...new Set(people.map((p) => p.division))];
  const has = (r: Row, k: Issue) =>
    k === 'short' ? r.s.shortDays.length > 0 : k === 'rejected' ? r.s.byStatus.rejected > 0 : k === 'overdue' ? r.od.length > 0 : k === 'leave' ? r.s.clashDays.length > 0 : r.s.taskH + r.s.leaveLogH === 0;

  // Lọc Khối + tìm kiếm trước (ô số đếm trên tập này), rồi mới lọc theo ô số đang chọn
  const base = all.filter((r) => (!division || r.p.division === division) && (!projectSel || (byUser.get(r.p.id) || []).some((w) => inPm(w) && issueOf(w.issue).project === projectSel)) && (!q.trim() || r.p.name.toLowerCase().includes(q.trim().toLowerCase())));
  const val = (r: Row): string | number =>
    sort.col === 'name' ? r.p.name : sort.col === 'division' ? r.p.division : sort.col === 'taskH' ? r.s.taskH : sort.col === 'congWork' ? r.s.congWork : sort.col === 'cong' ? r.cong : r.s.shortDays.length;
  const rows = base
    .filter((r) => (!issue || has(r, issue)) && (!picked || picked.users.includes(r.p.id)))
    .sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'vi') || a.p.name.localeCompare(b.p.name, 'vi');
      return c * sort.dir;
    });
  const pg = usePaging(rows);
  const odRow = all.find((r) => r.p.id === odUser);

  const odProjects = (x: LateItem) =>
    x.kind === 'approve' ? x.openProjects! : [...new Set<string>((byUser.get(x.user) || []).filter((w) => w.date === x.from && !w.submittedAt).map((w) => (pm && pmAt(issueOf(w.issue).project, w.date) !== pm ? '' : issueOf(w.issue).project)))];
  const count = (k: Issue) => base.filter((r) => has(r, k)).length;
  const total = (f: (r: Row) => number, rs: Row[] = rows) => rs.reduce((a, r) => a + f(r), 0);
  const toggle = (k: Issue) => setIssue((cur) => (cur === k ? null : k));
  const sortBy = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col ? ((-s.dir) as 1 | -1) : col === 'name' || col === 'division' ? 1 : -1 }));
  const sortIcon = (c: SortCol) => (sort.col !== c ? <ArrowUpDown size={11} className="text-slate-400" /> : sort.dir > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />);
  const Th: React.FC<{ col?: SortCol; right?: boolean; children: React.ReactNode; title?: string }> = ({ col, right, children, title }) => (
    <th className={`${erp.th} ${right ? 'text-right' : 'text-left'}`} title={title}>
      {col ? (
        <button type="button" onClick={() => sortBy(col)} className={`inline-flex items-center gap-1 cursor-pointer ${right ? 'flex-row-reverse' : ''}`}>
          {children} {sortIcon(col)}
        </button>
      ) : (
        children
      )}
    </th>
  );

  const exportExcel = () => {
    const head = ['STT', 'Nhân viên', 'Chức danh', 'Khối', 'Số dự án', 'Giờ log task', 'Giờ log task tính công', 'Log phép (giờ)', 'Số công', 'Ngày thiếu giờ', ...STATUS_ORDER.map((st) => `${STATUS_META[st].label} (giờ)`), 'Phép cần xử lý (ngày)', 'Quá hạn submit (ngày)', 'Quá hạn duyệt (tuần)'];
    const body = rows.map((r, i) => [
      i + 1, r.p.name, r.p.title, r.p.division, r.s.projects, r.s.taskH, r.s.congWork, r.s.leaveLogH, Math.round(r.cong * 100) / 100,
      r.s.shortDays.map(dm).join(', '), ...STATUS_ORDER.map((st) => r.s.byStatus[st]), r.s.clashDays.map(dm).join(', '), odOf(r, 'submit').map((x) => dm(x.from)).join(', '), odOf(r, 'approve').map((x) => `${odPeriod(x)} (PM ${personOf(x.who).name})`).join(', '),
    ]);
    const ws = XLSX.utils.aoa_to_sheet([[`Tổng quan nhân sự · ${dmy(days[0])} – ${dmy(days[days.length - 1])}`], [], head, ...body]);
    ws['!cols'] = [{ wch: 5 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, { wch: 24 }, ...STATUS_ORDER.map(() => ({ wch: 12 })), { wch: 20 }, { wch: 24 }, { wch: 40 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Tong quan nhan su');
    XLSX.writeFile(wb, `Timesheet_tong_quan_${days[0]}_${days[days.length - 1]}.xlsx`);
  };

  return (
    <>
      {pm && (
        <PmApprovals
          pm={pm}
          logs={logs}
          leaves={leaves}
          month={days[0].slice(0, 7)}
          today={today}
          onPick={(x, label) => {
            setProject('');
            setQ('');
            setIssue(null);
            onGoto(x.from);
            setPicked({ label, users: x.users });
          }}
        />
      )}
      {/* Thanh lọc */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="hcns-filter">
        <span className="flex items-center gap-1.5 font-semibold text-[#1e3a5f] pr-3 border-r border-slate-200 whitespace-nowrap">
          <Filter size={13} className="text-[#1f5fa8]" />
          Lọc
        </span>
        {pm && <label className="flex items-center gap-1.5">
          <span className="text-slate-600">Dự án</span>
          <select className={`${erp.input} h-7 w-64`} value={projectSel} onChange={(e) => setProject(e.target.value)} data-testid="ov-project">
            <option value="">Tất cả dự án tôi quản lý</option>
            {pmProjects.map((c) => (
              <option key={c} value={c}>
                {c} - {projectOf(c).name}
              </option>
            ))}
          </select>
        </label>}
        {!onlyDivision && !pm && <label className="flex items-center gap-1.5">
          <span className="text-slate-600">Khối</span>
          <select className={`${erp.input} h-7 w-44`} value={division} onChange={(e) => setDivision(e.target.value)}>
            <option value="">Tất cả khối</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>}
        {period}
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhân viên" className={`${erp.input} h-7 w-48 pl-7`} />
        </div>
      </div>

      {/* Ô số — bấm để lọc danh sách */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox
          label="Nhân sự"
          value={<>{base.length}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          sub={`${base.length - count('nolog')} có log · ${fmtH(total((r) => r.s.taskH, base))}h log task`}
        />
        <KpiBox
          label="Nhân sự thiếu giờ"
          value={<>{count('short')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('short') ? 'bad' : 'good'}
          onClick={() => toggle('short')}
          active={issue === 'short'}
          badge={issue === 'short' ? 'Đang lọc' : undefined}
          sub={`${total((r) => r.s.shortDays.length, base)} ngày thiếu · bấm để lọc`}
        />
        <KpiBox
          label="Bị từ chối"
          value={<>{count('rejected')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('rejected') ? 'bad' : 'good'}
          onClick={() => toggle('rejected')}
          active={issue === 'rejected'}
          badge={issue === 'rejected' ? 'Đang lọc' : undefined}
          sub={`${fmtH(total((r) => r.s.byStatus.rejected, base))}h bị từ chối · bấm để lọc`}
        />
        <KpiBox
          label="Phép cần xử lý"
          value={<>{count('leave')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('leave') ? 'bad' : 'good'}
          onClick={() => toggle('leave')}
          active={issue === 'leave'}
          badge={issue === 'leave' ? 'Đang lọc' : undefined}
          sub={`${total((r) => r.s.clashDays.length, base)} ngày log phép lệch đơn · bấm để lọc`}
        />
        <KpiBox
          label="Quá hạn"
          value={<>{count('overdue')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('overdue') ? 'bad' : 'good'}
          onClick={() => toggle('overdue')}
          active={issue === 'overdue'}
          badge={issue === 'overdue' ? 'Đang lọc' : undefined}
          sub={`Submit ${total((r) => odOf(r, 'submit').length, base)} ngày · Duyệt ${total((r) => odOf(r, 'approve').length, base)} tuần`}
        />
      </div>

      <Panel
        title={`Tổng quan nhân sự ${onlyDivision ?? (pm ? 'dự án tôi quản lý' : 'toàn công ty')}`}
        icon={Users}
        noPad
        actions={
          <>
            {issue && (
              <button type="button" onClick={() => setIssue(null)} className="inline-flex items-center gap-1 h-7 px-2 rounded-[3px] border border-[#1f5fa8] bg-[#eaf2fc] text-[11.5px] font-semibold text-[#1f5fa8] cursor-pointer">
                {ISSUE_LABEL[issue]} <X size={12} />
              </button>
            )}
            {picked && (
              <button type="button" onClick={() => setPicked(null)} data-testid="pm-picked" className="inline-flex items-center gap-1 h-7 px-2 rounded-[3px] border border-[#1f5fa8] bg-[#eaf2fc] text-[11.5px] font-semibold text-[#1f5fa8] cursor-pointer">
                {picked.label} <X size={12} />
              </button>
            )}
            <Btn icon={Download} className="!h-7 !px-2.5" onClick={exportExcel} disabled={!rows.length}>
              Xuất Excel
            </Btn>
          </>
        }
        footer="Giờ log task: mọi trạng thái. Giờ log task tính công: chỉ giờ task đã duyệt, mỗi ngày ≤ 8h − phép. Số công = (giờ log task tính công + giờ phép có lương đã duyệt + ngày lễ) / 8; người chấm công tự động luôn đủ công, không báo thiếu giờ. Thiếu giờ: ngày làm việc đã qua log < 8h (gồm log phép hợp lệ). Phép cần xử lý: log phép lệch đơn phép hoặc đơn bị từ chối. Quá hạn submit: qua 24h ngày làm việc kế tiếp (tuần cuối tháng: hạn chốt công) mà còn giờ chưa submit hoặc chưa log. Quá hạn duyệt: qua 24h thứ 3 tuần sau (tuần cuối tháng: hạn chốt công) mà PM chưa duyệt / từ chối. Bấm ô Quá hạn để xem chi tiết. Bấm một dòng để xem lưới log work của người đó."
      >
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="hcns-table">
            <thead>
              <tr>
                <th className={`${erp.th} w-10 text-center`}>STT</th>
                <Th col="name">Nhân viên</Th>
                <Th col="division">Khối</Th>
                <Th right>Số dự án</Th>
                <Th col="taskH" right title="Tổng giờ log task mọi trạng thái (chưa submit, chờ duyệt, từ chối, đã duyệt), không gồm log phép">Giờ log task</Th>
                <Th col="congWork" right title="Giờ task Đã duyệt, ngày làm việc đến hôm nay, mỗi ngày tối đa 8h − giờ phép đã duyệt">Giờ log task tính công</Th>
                <Th right title="Giờ log vào issue Nghỉ phép của dự án">Log phép</Th>
                <Th col="cong" right>Số công</Th>
                <Th col="short" right>Ngày thiếu giờ</Th>
                <Th>Giờ theo trạng thái duyệt</Th>
                <Th>Phép cần xử lý</Th>
                <Th title="Submit: số ngày nhân viên chưa submit. Duyệt: số tuần PM chưa duyệt / từ chối. Bấm để xem chi tiết">Quá hạn</Th>
                <th className={`${erp.th} w-8`} />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((r, i) => (
                <tr key={r.p.id} onClick={() => onOpen(r.p.id)} className={`${erp.tr} cursor-pointer`} title="Bấm để xem lưới log work của người này">
                  <td className={`${erp.td} text-center text-slate-500`}>{pg.start + i + 1}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    <p className="font-semibold text-[#1f5fa8]">{r.p.name}{STAFFING.has(r.p.id) && <span title={STAFFING_HINT} className="ml-1.5 inline-block px-1.5 rounded-[3px] border border-teal-300 bg-teal-50 text-[10.5px] font-semibold leading-4 text-teal-700">Staffing</span>}</p>
                    <p className="text-[11px] text-slate-500">{r.p.title}</p>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`}>{r.p.division}</td>
                  <td className={`${erp.td} ${erp.num}`}>{r.s.projects || '—'}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{r.s.taskH ? fmtH(r.s.taskH) : <span className="text-rose-600">Chưa log</span>}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold text-emerald-700`}>{fmtH(r.s.congWork)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{r.s.leaveLogH ? fmtH(r.s.leaveLogH) : '—'}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{fmtH(r.cong)}</td>
                  <td className={`${erp.td} ${erp.num} ${r.s.shortDays.length ? 'text-rose-600 font-semibold' : 'text-slate-400'}`} title={r.s.shortDays.map(dm).join(', ') || undefined}>
                    {r.s.auto ? <span className="text-[11px] font-normal text-slate-500">chấm công tự động</span> : r.s.shortDays.length || '—'}
                  </td>
                  <td className={erp.td}>
                    <span className="flex flex-wrap gap-1">
                      {STATUS_ORDER.filter((st) => r.s.byStatus[st] > 0).map((st) => (
                        <span key={st} title={STATUS_META[st].label} className={`inline-flex items-center px-1.5 h-5 rounded-[4px] text-[11px] font-semibold tabular-nums ${STATUS_META[st].cell}`}>
                          {fmtH(r.s.byStatus[st])}h
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap ${r.s.clashDays.length ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
                    {r.s.clashDays.length ? `${r.s.clashDays.length} ngày · ${r.s.clashDays.slice(0, 3).map(dm).join(', ')}${r.s.clashDays.length > 3 ? '…' : ''}` : '—'}
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {r.od.length ? (
                      <button type="button" onClick={(e) => (e.stopPropagation(), setOdUser(r.p.id))} className="inline-flex gap-1 cursor-pointer rounded-[3px] hover:ring-2 hover:ring-[#1f5fa8]/40" title="Bấm để xem chi tiết quá hạn" data-testid={`od-${r.p.id}`}>
                        {(['submit', 'approve'] as LateKind[]).filter((k) => odOf(r, k).length).map((k) => (
                          <Tag key={k} cls={OD[k].cls}>{OD[k].short} {odOf(r, k).length} {OD[k].unit}</Tag>
                        ))}
                      </button>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className={`${erp.td} text-center text-slate-400`}>
                    <ChevronRight size={14} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={13} className={`${erp.td} py-6 text-center text-slate-500`}>
                    Không có nhân sự phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={erp.td} colSpan={3}>
                    Tổng ({rows.length} người)
                  </td>
                  <td className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.taskH))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.congWork))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.leaveLogH))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.cong))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{total((r) => r.s.shortDays.length)}</td>
                  <td className={erp.td}>
                    <span className="flex flex-wrap gap-1">
                      {STATUS_ORDER.map((st) => total((r) => r.s.byStatus[st])).map((h, k) =>
                        h > 0 ? (
                          <span key={k} title={STATUS_META[STATUS_ORDER[k]].label} className={`inline-flex items-center px-1.5 h-5 rounded-[4px] text-[11px] font-semibold tabular-nums ${STATUS_META[STATUS_ORDER[k]].cell}`}>
                            {fmtH(h)}h
                          </span>
                        ) : null,
                      )}
                    </span>
                  </td>
                  <td className={erp.td}>{total((r) => r.s.clashDays.length)} ngày</td>
                  <td className={`${erp.td} whitespace-nowrap`}>Submit {total((r) => odOf(r, 'submit').length)} ngày · Duyệt {total((r) => odOf(r, 'approve').length)} tuần</td>
                  <td className={erp.td} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <TablePager {...pg} className="border-t border-slate-200" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-t border-slate-200 text-[11px] text-slate-500">
          <span>Màu giờ theo trạng thái duyệt:</span>
          {STATUS_ORDER.map((st) => (
            <span key={st} className="flex items-center gap-1">
              <span className={`w-3 h-3 rounded-[2px] ${STATUS_META[st].cell}`} /> {STATUS_META[st].label}
            </span>
          ))}
        </div>
      </Panel>
      {odRow && (
        <AttModal
          title={`Quá hạn · ${odRow.p.name}`}
          icon={TimerOff}
          width="max-w-3xl"
          onClose={() => setOdUser(null)}
          footer={<><Btn onClick={() => (setOdUser(null), onOpen(odRow.p.id))}>Xem timesheet</Btn><Btn onClick={() => setOdUser(null)}>Đóng</Btn></>}
        >
          <div className="max-h-[60vh] overflow-auto">
            <table className={erp.table} data-testid="od-detail">
              <thead>
                <tr>{['Loại', 'Ngày / tuần', 'Dự án', 'Hạn', 'Người cần xử lý'].map((h) => <th key={h} className={`${erp.th} text-left`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {odRow.od.map((x) => (
                  <tr key={x.id}>
                    <td className={erp.td}><Tag cls={OD[x.kind].cls}>{OD[x.kind].label}</Tag></td>
                    <td className={`${erp.td} whitespace-nowrap`}>{odPeriod(x)}</td>
                    <td className={erp.td}>
                      {odProjects(x).map((id) => (id ? <p key={id}><span className={erp.code}>{id}</span> - {projectOf(id).name}</p> : <p key="other" className="text-slate-500">Dự án khác</p>))}
                      {!odProjects(x).length && <span className="text-slate-500">Không log giờ</span>}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      24h {dmy(x.deadline)}
                      <span className="block text-[11px] text-rose-600">Trễ {daysBetween(x.deadline, today).length - 1} ngày</span>
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>{personOf(x.who).name}<span className="block text-[11px] text-slate-500">{x.kind === 'approve' ? 'PM, cần duyệt hoặc từ chối' : 'Nhân viên, cần submit'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AttModal>
      )}
    </>
  );
};
