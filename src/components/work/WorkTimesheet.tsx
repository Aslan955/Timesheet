/**
 * iMIS Work — Timesheet (thay Tempo Timesheets) theo VTX-SX-HD-11 mục 5.4:
 *  - Bảng công của tôi: log work theo issue × ngày của kỳ (tuần, tách theo tháng); chuẩn 8h/ngày; so với giờ chấm công vân tay
 *    (không được thấp hơn); Submit cho PM / Team Lead; hạn nộp 17:30 ngày làm việc đầu tuần W+1 (kỳ cuối tháng: 17:30 ngày làm việc N+1).
 *  - Duyệt bảng công (Team Lead / PM): Approve ⇒ khoá; Reject (lý do) ⇒ người dùng sửa và nộp lại; hạn duyệt 17:30 ngày làm việc thứ 2 tuần W+1.
 *  - Team: nhóm Tracking mặc định (mọi nhân sự), team theo project; Project Admin cập nhật nhân sự ra / vào.
 *  - Kỳ chốt công: tháng T khoá sau 17:30 ngày làm việc thứ 2 tháng T+1; System Admin mở khoá kỳ (Period Unlock) khi có yêu cầu đặc biệt.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock, Eye, Lock, Plus, RotateCcw, Send, ShieldCheck, Trash2, Undo2, Unlock, Users, XCircle } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, KpiBox, Panel, Tag, erp } from '../erp/Erp';
import {
  Issue, Period, SHEET_LABEL, SYS_ADMINS, Sheet, SheetStatus, Team, WORK_PEOPLE, WorkState, addDays, approveDeadline, attendanceOf, canAdmin, dmy, dt, isWorkday, lockReason, loggedOn, monthEnd, monthLockAt, monthLocked, openIssue, periodDays, periodOf,
  projectOf, reviewerOf, sheetOf, submitDeadline, todayIso, useWork, useWorkUser, weekdayOf, workActions,
} from '../../work/workStore';
import { Avatar, TypeIcon, WModal, WorkToolbar, flash } from './workUi';

import { PagedRows } from '../erp/Paging';
const STATUS_CLS: Record<SheetStatus, string> = {
  open: 'bg-slate-100 text-slate-700 border-slate-300',
  submitted: 'bg-amber-50 text-amber-800 border-amber-300',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  rejected: 'bg-rose-50 text-rose-700 border-rose-300',
};
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const fmtH = (h: number) => (h ? (Math.round(h * 100) / 100).toLocaleString('en-US') : '');
const prevPeriod = (p: Period) => periodOf(addDays(p.start, -1));
const nextPeriod = (p: Period) => periodOf(addDays(p.end, 1));
/** Kiểm tra trước khi nộp: mỗi ngày làm việc tổng giờ log ≥ giờ chấm công vân tay. */
export const sheetIssues = (st: WorkState, user: string, p: Period) => {
  const days = periodDays(p).filter((d) => d < todayIso());
  return days
    .filter((d) => isWorkday(d))
    .map((d) => ({ d, log: loggedOn(st, user, d), att: attendanceOf(user, d) }))
    .filter((x) => x.log < x.att);
};
const isLead = (st: WorkState, user: string) => SYS_ADMINS.includes(user) || st.teams.some((t) => t.lead === user);

type Tab = 'mine' | 'approve' | 'teams' | 'periods' | 'rules';
export const WorkTimesheetPage: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const [tab, setTab] = useState<Tab>('mine');
  const lead = isLead(s, user);
  const pending = s.sheets.filter((x) => x.status === 'submitted' && x.reviewer === user).length;
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar crumbs={['iMIS Work · Quản lý công việc', 'Timesheet']} title="Timesheet — bảng công theo log work (thay Tempo)" />
      <div className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
        <FolderTabs<Tab>
          tabs={[
            { key: 'mine', label: 'Bảng công của tôi', icon: Clock },
            ...(lead ? [{ key: 'approve' as Tab, label: `Duyệt bảng công${pending ? ` (${pending})` : ''}`, icon: CalendarCheck }] : []),
            { key: 'teams', label: 'Team', icon: Users },
            { key: 'periods', label: 'Kỳ chốt công', icon: Lock },
            { key: 'rules', label: 'Quy định & phân quyền', icon: ShieldCheck },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="p-3 bg-[#fafbfc] space-y-3">
          {tab === 'mine' && <MySheet />}
          {tab === 'approve' && lead && <ApproveSheets />}
          {tab === 'teams' && <Teams />}
          {tab === 'periods' && <Periods />}
          {tab === 'rules' && <Rules />}
        </div>
      </div>
    </ErpPage>
  );
};

// ==========================================================================
// Lưới bảng công (issue × ngày)
// ==========================================================================
const SheetGrid: React.FC<{ user: string; p: Period; readOnly?: boolean }> = ({ user, p, readOnly }) => {
  const s = useWork();
  const me = useWorkUser();
  const days = periodDays(p);
  const [extra, setExtra] = useState<string[]>([]);
  const [add, setAdd] = useState('');
  const rows = useMemo(() => {
    const ids = new Set(s.issues.filter((i) => i.worklogs.some((w) => w.by === user && w.date >= p.start && w.date <= p.end)).map((i) => i.id));
    extra.forEach((x) => ids.add(x));
    return s.issues.filter((i) => ids.has(i.id));
  }, [s.issues, user, p, extra]);
  const candidates = s.issues.filter((i) => !i.archived && i.type !== 'Epic' && (i.assignee === user || i.watchers.includes(user)) && !rows.some((r) => r.id === i.id) && i.status !== 'closed');
  const hours = (i: Issue, d: string) => i.worklogs.filter((w) => w.by === user && w.date === d).reduce((t, w) => t + w.hours, 0);
  const editable = !readOnly && user === me;
  const set = (i: Issue, d: string, v: string) => {
    const h = v === '' ? 0 : Number(v);
    if (!(h >= 0 && h <= 24)) return flash('Số giờ từ 0 đến 24', 'error');
    const err = workActions.setDayHours(user, i.id, d, Math.round(h * 4) / 4);
    if (err) flash(err, 'error');
  };
  const dayLog = days.map((d) => loggedOn(s, user, d));
  const dayAtt = days.map((d) => attendanceOf(user, d));
  const total = dayLog.reduce((a, b) => a + b, 0);
  return (
    <div className="overflow-auto">
      <table className={erp.table} data-testid={readOnly ? 'ts-grid-ro' : 'ts-grid'}>
        <thead>
          <tr>
            <th className={`${erp.th} text-left min-w-[280px]`}>Issue</th>
            {days.map((d) => (
              <th key={d} className={`${erp.th} w-[64px] ${!isWorkday(d) ? 'bg-slate-200 text-slate-500' : ''} ${d === todayIso() ? '!bg-[#deebff]' : ''}`}>
                {WD[weekdayOf(d)]}
                <div className="font-normal text-[10.5px]">{dmy(d).slice(0, 5)}</div>
              </th>
            ))}
            <th className={erp.th}>Tổng</th>
          </tr>
        </thead>
        <tbody>
          <PagedRows rows={rows} render={(i) => {
            const pj = projectOf(s, i.projectId);
            const t = days.reduce((a, d) => a + hours(i, d), 0);
            return (
              <tr key={i.id} className={erp.tr}>
                <td className={erp.td}>
                  <span className="flex items-center gap-1.5">
                    <TypeIcon type={i.type} size={14} />
                    <button type="button" className="font-mono text-[#1f5fa8] hover:underline text-[12px]" onClick={() => openIssue(i.id)}>
                      {i.key}
                    </button>
                    <span className="truncate max-w-[260px]" title={i.summary}>
                      {i.summary}
                    </span>
                  </span>
                  <span className="text-[10.5px] text-slate-400">{pj?.name}{pj?.title && pj.title !== pj.name ? ` · ${pj.title}` : ''}</span>
                </td>
                {days.map((d) => {
                  const h = hours(i, d);
                  const lr = editable ? lockReason(s, user, d) : 'ro';
                  return (
                    <td key={d} className={`${erp.td} p-0 ${!isWorkday(d) ? 'bg-slate-50' : ''}`}>
                      {editable && !lr ? (
                        <input
                          key={`${i.id}${d}${h}`}
                          defaultValue={h || ''}
                          onBlur={(e) => Number(e.target.value || 0) !== h && set(i, d, e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                          className="w-full h-8 text-right px-1.5 tabular-nums bg-transparent outline-none focus:bg-white focus:ring-2 focus:ring-[#4c9aff]"
                          data-testid={`cell-${i.key}-${d}`}
                        />
                      ) : (
                        <div className="h-8 flex items-center justify-end px-1.5 tabular-nums text-slate-700" title={lr !== 'ro' ? lr : ''}>
                          {fmtH(h)}
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className={`${erp.td} ${erp.num} font-semibold`}>{fmtH(t)}</td>
              </tr>
            );
          }} />
          {!rows.length && (
            <tr>
              <td colSpan={days.length + 2} className={`${erp.td} text-center text-slate-400 py-4`}>
                Chưa log work kỳ này
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className={erp.totalRow}>
            <td className={erp.td}>Tổng giờ log</td>
            {dayLog.map((h, k) => (
              <td key={k} className={`${erp.td} ${erp.num}`}>
                {fmtH(h)}
              </td>
            ))}
            <td className={`${erp.td} ${erp.num}`}>{fmtH(total)}</td>
          </tr>
          <tr className="bg-white">
            <td className={`${erp.td} text-slate-600`}>Chấm công vân tay</td>
            {dayAtt.map((h, k) => (
              <td key={k} className={`${erp.td} ${erp.num} text-slate-500`}>
                {fmtH(h)}
              </td>
            ))}
            <td className={`${erp.td} ${erp.num} text-slate-500`}>{fmtH(dayAtt.reduce((a, b) => a + b, 0))}</td>
          </tr>
          <tr className="bg-white">
            <td className={`${erp.td} text-slate-600`}>Chênh lệch (log − vân tay)</td>
            {days.map((d, k) => {
              const diff = dayLog[k] - dayAtt[k];
              const bad = isWorkday(d) && d < todayIso() && diff < 0;
              return (
                <td key={d} className={`${erp.td} ${erp.num} ${bad ? 'text-rose-700 font-bold bg-rose-50' : diff > 0 ? 'text-slate-500' : 'text-slate-300'}`} data-testid={bad ? `ts-short-${d}` : undefined}>
                  {dayAtt[k] || dayLog[k] ? (diff > 0 ? `+${fmtH(diff)}` : diff < 0 ? `−${fmtH(-diff)}` : '0') : ''}
                </td>
              );
            })}
            <td className={erp.td} />
          </tr>
        </tfoot>
      </table>
      {editable && (
        <div className="flex items-center gap-1.5 mt-2">
          <select value={add} onChange={(e) => setAdd(e.target.value)} className={`${erp.input} h-7 w-[420px] cursor-pointer`} data-testid="ts-add">
            <option value="">+ Thêm dòng issue để log (issue tôi được giao / theo dõi)</option>
            {candidates.map((i) => (
              <option key={i.id} value={i.id}>
                {i.key} — {i.summary}
              </option>
            ))}
          </select>
          <Btn icon={Plus} className="h-7" disabled={!add} onClick={() => (setExtra([...extra, add]), setAdd(''))}>
            Thêm
          </Btn>
          <span className="text-[11.5px] text-slate-500 ml-2">Bấm vào ô để nhập số giờ (bước 0,25). Ô khoá: kỳ đã nộp / đã duyệt, tháng đã chốt hoặc ngày tương lai.</span>
        </div>
      )}
    </div>
  );
};

// ==========================================================================
// Bảng công của tôi
// ==========================================================================
const MySheet: React.FC = () => {
  const s = useWork();
  const user = useWorkUser();
  const [p, setP] = useState<Period>(periodOf(todayIso()));
  const sh = sheetOf(s, user, p);
  const short = sheetIssues(s, user, p);
  const total = periodDays(p).reduce((a, d) => a + loggedOn(s, user, d), 0);
  const att = periodDays(p).reduce((a, d) => a + attendanceOf(user, d), 0);
  const workdays = periodDays(p).filter(isWorkday).length;
  const sd = submitDeadline(p);
  const ad = approveDeadline(p);
  const now = new Date().toISOString();
  const locked = monthLocked(s, p.month);
  const isCurrent = p.end >= todayIso();
  const lateSubmit = sh.status === 'open' && now > sd;
  const submit = () => {
    if (locked) return flash('Tháng đã khoá công, không nộp được — liên hệ System Admin mở khoá kỳ', 'error');
    if (short.length) return flash(`Không nộp được: ${short.length} ngày tổng giờ log thấp hơn chấm công vân tay (${short.map((x) => dmy(x.d).slice(0, 5)).join(', ')})`, 'error');
    if (!total) return flash('Kỳ này chưa có giờ log', 'error');
    workActions.submitSheet(user, p);
    flash(`Đã submit bảng công kỳ ${dmy(p.start)}–${dmy(p.end)} cho ${reviewerOf(s, user)}`);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Btn icon={ChevronLeft} className="h-8" onClick={() => setP(prevPeriod(p))} data-testid="ts-prev">
          Kỳ trước
        </Btn>
        <div className="px-3 h-8 inline-flex items-center rounded-[3px] bg-white border border-slate-300 font-semibold text-[13px]" data-testid="ts-period">
          Kỳ {dmy(p.start)} – {dmy(p.end)}
        </div>
        <Btn className="h-8" disabled={isCurrent} onClick={() => setP(nextPeriod(p))} data-testid="ts-next">
          Kỳ sau <ChevronRight size={14} />
        </Btn>
        <Tag cls={STATUS_CLS[sh.status]}>{SHEET_LABEL[sh.status]}</Tag>
        {locked && (
          <Tag cls="bg-slate-800 text-white border-slate-800" icon={Lock}>
            Tháng {p.month.split('-').reverse().join('/')} đã khoá
          </Tag>
        )}
        <span className="ml-auto flex gap-1.5">
          {(sh.status === 'open' || sh.status === 'rejected') && (
            <Btn variant="primary" icon={Send} onClick={submit} disabled={locked} data-testid="ts-submit">
              {sh.status === 'rejected' ? 'Submit lại' : 'Submit timesheet'}
            </Btn>
          )}
          {sh.status === 'submitted' && !locked && (
            <Btn icon={Undo2} onClick={() => (workActions.recallSheet(user, p), flash('Đã rút lại bảng công để sửa'))} data-testid="ts-recall">
              Rút lại để sửa
            </Btn>
          )}
        </span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Tổng giờ log" value={fmtH(total) || '0'} sub={`Chuẩn ${workdays * 8} giờ (8h × ${workdays} ngày làm việc)`} tone={total >= workdays * 8 ? 'good' : 'neutral'} />
        <KpiBox label="Chấm công vân tay" value={fmtH(att) || '0'} sub="Không gồm nghỉ trưa" />
        <KpiBox label="Ngày log thiếu" value={<span className={short.length ? 'text-rose-700' : ''}>{short.length}</span>} tone={short.length ? 'bad' : 'good'} sub={short.length ? 'Log < giờ vân tay — chưa nộp được' : 'Đủ điều kiện nộp'} />
        <KpiBox label="Hạn nộp" value={<span className={`text-[16px] ${lateSubmit ? 'text-rose-700' : ''}`}>{dt(sd)}</span>} tone={lateSubmit ? 'bad' : 'neutral'} sub={p.end === monthEnd(p.month) ? 'Kỳ cuối tháng — theo ngày làm việc cuối tháng' : '17:30 ngày làm việc đầu tuần W+1'} />
        <KpiBox label="Người duyệt · hạn duyệt" value={<span className="text-[15px]">{sh.reviewer}</span>} sub={`Duyệt trước ${dt(ad)}`} />
      </div>
      {sh.status === 'rejected' && (
        <div className="flex items-start gap-2 bg-rose-50 border border-rose-300 text-rose-900 rounded-[4px] px-3 py-2 text-[12.5px]" data-testid="ts-rejected">
          <XCircle size={15} className="mt-0.5 shrink-0" />
          <span>
            <b>{sh.decidedBy}</b> từ chối lúc {dt(sh.decidedAt || '')}: {sh.reason}. Cập nhật lại giờ log rồi bấm <b>Submit lại</b>.
          </span>
        </div>
      )}
      {short.length > 0 && sh.status !== 'approved' && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-[4px] px-3 py-2 text-[12.5px]">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>Tổng thời gian làm việc mỗi ngày theo timesheet không được nhỏ hơn giờ chấm công vân tay. Thiếu: {short.map((x) => `${dmy(x.d).slice(0, 5)} (log ${fmtH(x.log) || 0}h / vân tay ${x.att}h)`).join(' · ')}.</span>
        </div>
      )}
      <Panel title={`Bảng công ${user}`} icon={Clock} noPad>
        <div className="p-2">
          <SheetGrid user={user} p={p} />
        </div>
      </Panel>
      {sh.log.length > 0 && (
        <Panel title="Lịch sử bảng công kỳ này" icon={Clock} noPad>
          <table className={erp.table}>
            <tbody>
              <PagedRows rows={[...sh.log].reverse()} render={(l, k) => (
                <tr key={k} className={erp.tr}>
                  <td className={`${erp.td} whitespace-nowrap w-40`}>{dt(l.at)}</td>
                  <td className={`${erp.td} w-44`}>{l.by}</td>
                  <td className={`${erp.td} font-semibold w-40`}>{l.action}</td>
                  <td className={erp.td}>{l.note || ''}</td>
                </tr>
              )} />
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
};

// ==========================================================================
// Duyệt bảng công (Team Lead / PM)
// ==========================================================================
const ApproveSheets: React.FC = () => {
  const s = useWork();
  const user = useWorkUser();
  const [p, setP] = useState<Period>(prevPeriod(periodOf(todayIso())));
  const [view, setView] = useState('');
  const [rej, setRej] = useState<Sheet | null>(null);
  const [reason, setReason] = useState('');
  const sys = SYS_ADMINS.includes(user);
  const people = [...new Set<string>(s.teams.filter((t) => t.lead === user && (!t.system || sys)).flatMap((t) => t.members))].filter((u) => u !== user || sys);
  const rows = people.map((u) => ({ u, sh: sheetOf(s, u, p), team: s.teams.find((t) => !t.system && t.members.includes(u))?.name || 'Tracking' })).filter((r) => r.sh.reviewer === user || sys);
  const sd = submitDeadline(p);
  const locked = monthLocked(s, p.month);
  const subm = rows.filter((r) => r.sh.status === 'submitted');
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Btn icon={ChevronLeft} className="h-8" onClick={() => setP(prevPeriod(p))}>
          Kỳ trước
        </Btn>
        <div className="px-3 h-8 inline-flex items-center rounded-[3px] bg-white border border-slate-300 font-semibold text-[13px]">
          Kỳ {dmy(p.start)} – {dmy(p.end)}
        </div>
        <Btn className="h-8" disabled={p.end >= todayIso()} onClick={() => setP(nextPeriod(p))}>
          Kỳ sau <ChevronRight size={14} />
        </Btn>
        <span className="text-[12px] text-slate-500">Hạn nộp {dt(sd)} · hạn duyệt {dt(approveDeadline(p))}{locked ? ' · tháng đã khoá' : ''}</span>
        <Btn
          variant="success"
          icon={CheckCircle2}
          className="ml-auto"
          disabled={!subm.length || locked}
          onClick={() => {
            subm.forEach((r) => workActions.decideSheet(user, r.sh.id, true));
            flash(`Đã duyệt ${subm.length} bảng công`);
          }}
          data-testid="ap-all"
        >
          Duyệt tất cả bảng công đã nộp ({subm.length})
        </Btn>
      </div>
      <Panel title={`Bảng công cần duyệt — ${rows.length} người`} icon={CalendarCheck} noPad footer="Approve ⇒ bảng công chuyển Đã duyệt và bị khoá. Reject ⇒ người dùng sửa lại giờ log và nộp lại. Phát hiện thiếu giờ, log sai task hoặc sai account thì Reject kèm lý do.">
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ap-table">
            <thead>
              <tr>
                {['Nhân sự', 'Team', 'Trạng thái', 'Giờ log', 'Vân tay', 'Ngày thiếu', 'Nộp lúc', 'Thao tác'].map((h) => (
                  <th key={h} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={({ u, sh, team }) => {
                const tot = periodDays(p).reduce((a, d) => a + loggedOn(s, u, d), 0);
                const att = periodDays(p).reduce((a, d) => a + attendanceOf(u, d), 0);
                const short = sheetIssues(s, u, p);
                const late = sh.submittedAt ? sh.submittedAt > sd : new Date().toISOString() > sd;
                return (
                  <React.Fragment key={u}>
                    <tr className={erp.tr} data-testid={`ap-${u}`}>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar name={u} size={20} /> {u}
                        </span>
                      </td>
                      <td className={erp.td}>{team}</td>
                      <td className={erp.td}>
                        <Tag cls={STATUS_CLS[sh.status]}>{SHEET_LABEL[sh.status]}</Tag>
                        {sh.status === 'open' && late && <span className="ml-1 text-[11px] text-rose-700 font-semibold">Quá hạn nộp</span>}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{fmtH(tot) || 0}</td>
                      <td className={`${erp.td} ${erp.num}`}>{fmtH(att) || 0}</td>
                      <td className={`${erp.td} ${erp.num} ${short.length ? 'text-rose-700 font-bold' : 'text-slate-300'}`}>{short.length || '—'}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        {sh.submittedAt ? (
                          <span className={late ? 'text-rose-700' : ''}>
                            {dt(sh.submittedAt)}
                            {late ? ' (muộn)' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        <span className="flex items-center gap-1">
                          <Btn icon={Eye} className="h-6 !px-2 text-[11.5px]" onClick={() => setView(view === u ? '' : u)} data-testid={`ap-view-${u}`}>
                            {view === u ? 'Ẩn' : 'Xem'}
                          </Btn>
                          {sh.status === 'submitted' && !locked && (
                            <>
                              <Btn variant="success" icon={CheckCircle2} className="h-6 !px-2 text-[11.5px]" onClick={() => (workActions.decideSheet(user, sh.id, true), flash(`Đã duyệt bảng công của ${u}`))} data-testid={`ap-ok-${u}`}>
                                Approve
                              </Btn>
                              <Btn variant="danger" icon={XCircle} className="h-6 !px-2 text-[11.5px]" onClick={() => (setRej(sh), setReason(''))} data-testid={`ap-rej-${u}`}>
                                Reject
                              </Btn>
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                    {view === u && (
                      <tr>
                        <td colSpan={8} className="p-2 bg-slate-50 border border-slate-200">
                          <SheetGrid user={u} p={p} readOnly />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={8} className={`${erp.td} text-center text-slate-400 py-4`}>
                    Bạn chưa là Team Lead của team nào
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {rej && (
        <WModal
          open
          onClose={() => setRej(null)}
          title={`Reject bảng công ${rej.user} — kỳ ${dmy(rej.start)}–${dmy(rej.end)}`}
          footer={
            <>
              <Btn onClick={() => setRej(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                icon={XCircle}
                disabled={reason.trim().length < 5}
                onClick={() => {
                  workActions.decideSheet(user, rej.id, false, reason.trim());
                  flash(`Đã từ chối bảng công của ${rej.user}`);
                  setRej(null);
                }}
                data-testid="ap-rej-ok"
              >
                Reject
              </Btn>
            </>
          }
        >
          <label className="block">
            <span className="text-[12px] text-slate-600">Lý do * (thiếu giờ, log sai task, sai account…)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={`${erp.inputFull} h-auto py-1.5`} data-testid="ap-reason" />
          </label>
        </WModal>
      )}
    </>
  );
};

// ==========================================================================
// Team
// ==========================================================================
const Teams: React.FC = () => {
  const s = useWork();
  const user = useWorkUser();
  const [edit, setEdit] = useState<Team | null>(null);
  const canManage = (t?: Team) => SYS_ADMINS.includes(user) || (!!t && (t.lead === user || t.projects.some((pid) => canAdmin(projectOf(s, pid), user)))) || s.projects.some((p) => p.members.some((m) => m.name === user && m.role === 'admin'));
  return (
    <>
      <div className="flex items-start gap-2 bg-sky-50 border border-sky-200 text-sky-900 rounded-[4px] px-3 py-2 text-[12px]">
        <Users size={14} className="mt-0.5 shrink-0" />
        <span>Nhân sự đăng nhập lần đầu tự vào nhóm <b>Tracking</b> để quản lý, duyệt worklog tập trung. Project Admin cập nhật nhân sự ra / vào team ngay khi có thay đổi. Người duyệt bảng công = Team Lead của team (không tính Tracking) mà nhân sự thuộc về.</span>
      </div>
      <div className="flex justify-end">
        {canManage() && (
          <Btn variant="primary" icon={Plus} onClick={() => setEdit({ id: `t-${Date.now()}`, name: '', lead: user, members: [], projects: [] })} data-testid="team-new">
            Tạo team
          </Btn>
        )}
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        {s.teams.map((t) => (
          <Panel
            key={t.id}
            title={`${t.name}${t.system ? ' (mặc định)' : ''} — ${t.members.length} người`}
            icon={Users}
            actions={
              canManage(t) && !t.system ? (
                <>
                  <Btn className="h-7" onClick={() => setEdit(t)} data-testid={`team-edit-${t.name}`}>
                    Sửa
                  </Btn>
                  <Btn variant="danger" icon={Trash2} className="h-7" onClick={() => window.confirm(`Xoá team ${t.name}?`) && workActions.deleteTeam(user, t.id)}>
                    Xoá
                  </Btn>
                </>
              ) : undefined
            }
          >
            <div className="text-[12px] text-slate-600 mb-2">
              Team Lead (người duyệt): <b>{t.lead}</b>
              {t.projects.length > 0 && <> · Project: {t.projects.map((pid) => projectOf(s, pid)?.key).join(', ')}</>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {t.members.map((m) => (
                <span key={m} className="inline-flex items-center gap-1 h-6 pl-0.5 pr-2 rounded-full bg-slate-100 text-[12px]">
                  <Avatar name={m} size={20} /> {m}
                </span>
              ))}
            </div>
          </Panel>
        ))}
      </div>
      {edit && <TeamForm t={edit} onClose={() => setEdit(null)} />}
    </>
  );
};
const TeamForm: React.FC<{ t: Team; onClose: () => void }> = ({ t, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const [d, setD] = useState<Team>(t);
  const [add, setAdd] = useState('');
  return (
    <WModal
      open
      onClose={onClose}
      title={t.name ? `Sửa team ${t.name}` : 'Tạo team'}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            disabled={!d.name.trim() || !d.lead}
            onClick={() => {
              workActions.saveTeam(user, { ...d, name: d.name.trim() });
              flash('Đã lưu team');
              onClose();
            }}
            data-testid="team-save"
          >
            Lưu
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <label className="block">
          <span className="text-[12px] text-slate-600">Tên team *</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className={erp.inputFull} data-testid="team-name" />
        </label>
        <label className="block">
          <span className="text-[12px] text-slate-600">Team Lead (người duyệt bảng công) *</span>
          <select value={d.lead} onChange={(e) => setD({ ...d, lead: e.target.value })} className={`${erp.inputFull} cursor-pointer`}>
            {WORK_PEOPLE.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div>
          <span className="text-[12px] text-slate-600">Thành viên</span>
          <div className="flex gap-1.5 mt-0.5">
            <select value={add} onChange={(e) => setAdd(e.target.value)} className={`${erp.input} h-7 flex-1 cursor-pointer`} data-testid="team-add">
              <option value="">— Chọn nhân sự —</option>
              {WORK_PEOPLE.filter((n) => !d.members.includes(n)).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <Btn icon={Plus} className="h-7" disabled={!add} onClick={() => (setD({ ...d, members: [...d.members, add] }), setAdd(''))}>
              Thêm
            </Btn>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {d.members.map((m) => (
              <span key={m} className="inline-flex items-center gap-1 h-6 pl-0.5 pr-1 rounded-full bg-slate-100 text-[12px]">
                <Avatar name={m} size={20} /> {m}
                <button type="button" className="text-slate-400 hover:text-rose-600 ml-0.5" onClick={() => setD({ ...d, members: d.members.filter((x) => x !== m) })}>
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
        <div>
          <span className="text-[12px] text-slate-600">Gán project vào team</span>
          <select value="" onChange={(e) => e.target.value && setD({ ...d, projects: [...d.projects, e.target.value] })} className={`${erp.inputFull} cursor-pointer`}>
            <option value="">+ Thêm project</option>
            {s.projects.filter((p) => !d.projects.includes(p.id)).map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} — {p.title || p.name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {d.projects.map((pid) => (
              <span key={pid} className="inline-flex items-center gap-1 h-6 px-2 rounded bg-sky-50 text-[12px] text-sky-800">
                {projectOf(s, pid)?.key}
                <button type="button" onClick={() => setD({ ...d, projects: d.projects.filter((x) => x !== pid) })}>
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>
    </WModal>
  );
};

// ==========================================================================
// Kỳ chốt công (khoá tháng, mở khoá kỳ)
// ==========================================================================
const Periods: React.FC = () => {
  const s = useWork();
  const user = useWorkUser();
  const sys = SYS_ADMINS.includes(user);
  const months = Array.from({ length: 4 }, (_, k) => {
    const d = new Date(`${todayIso().slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (3 - k));
    return d.toISOString().slice(0, 7);
  });
  const [un, setUn] = useState<{ month: string; reason: string; until: string } | null>(null);
  return (
    <>
      <Panel title="Kỳ chốt công theo tháng" icon={Lock} noPad footer="Tháng T khoá sau 17:30 ngày làm việc thứ hai của tháng T+1 — dữ liệu chính thức chuyển HCNS tính lương. Chỉ System Admin được mở khoá kỳ (Period Unlock) khi có yêu cầu đặc biệt, có thời hạn và lý do.">
        <table className={erp.table} data-testid="period-table">
          <thead>
            <tr>
              {['Tháng', 'Khoá lúc', 'Trạng thái', 'Bảng công đã duyệt', 'Chờ duyệt', 'Chưa nộp / bị từ chối', 'Thao tác'].map((h) => (
                <th key={h} className={erp.th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const lock = monthLockAt(m);
              const locked = monthLocked(s, m);
              const u = s.unlocks.find((x) => x.month === m);
              const sh = s.sheets.filter((x) => x.start.slice(0, 7) === m);
              return (
                <tr key={m} className={erp.tr}>
                  <td className={`${erp.td} font-semibold`}>{m.split('-').reverse().join('/')}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{dt(lock)}</td>
                  <td className={erp.td}>
                    {locked ? (
                      <Tag cls="bg-slate-800 text-white border-slate-800" icon={Lock}>
                        Đã khoá
                      </Tag>
                    ) : u && new Date().toISOString() > lock ? (
                      <Tag cls="bg-amber-50 text-amber-800 border-amber-300" icon={Unlock}>
                        Mở khoá tạm đến {dmy(u.until)}
                      </Tag>
                    ) : (
                      <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Đang mở</Tag>
                    )}
                    {u && <div className="text-[11px] text-slate-500 mt-0.5">{u.by}: {u.reason}</div>}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{sh.filter((x) => x.status === 'approved').length}</td>
                  <td className={`${erp.td} ${erp.num}`}>{sh.filter((x) => x.status === 'submitted').length}</td>
                  <td className={`${erp.td} ${erp.num}`}>{sh.filter((x) => x.status === 'open' || x.status === 'rejected').length}</td>
                  <td className={erp.td}>
                    {sys && locked && (
                      <Btn icon={Unlock} className="h-7" onClick={() => setUn({ month: m, reason: '', until: addDays(todayIso(), 2) })} data-testid={`unlock-${m}`}>
                        Mở khoá kỳ
                      </Btn>
                    )}
                    {sys && u && !locked && (
                      <Btn icon={RotateCcw} className="h-7" onClick={() => (workActions.relockMonth(user, m), flash(`Đã khoá lại tháng ${m}`))}>
                        Khoá lại
                      </Btn>
                    )}
                    {!sys && <span className="text-[11.5px] text-slate-400">Chỉ System Admin</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      {un && (
        <WModal
          open
          onClose={() => setUn(null)}
          title={`Mở khoá kỳ chốt công tháng ${un.month.split('-').reverse().join('/')}`}
          footer={
            <>
              <Btn onClick={() => setUn(null)}>Huỷ</Btn>
              <Btn
                variant="primary"
                icon={Unlock}
                disabled={un.reason.trim().length < 5 || un.until < todayIso()}
                onClick={() => {
                  workActions.unlockMonth(user, un.month, un.reason.trim(), un.until);
                  flash(`Đã mở khoá tháng ${un.month} đến ${dmy(un.until)}`);
                  setUn(null);
                }}
                data-testid="unlock-ok"
              >
                Mở khoá
              </Btn>
            </>
          }
        >
          <div className="space-y-2.5">
            <label className="block">
              <span className="text-[12px] text-slate-600">Lý do mở khoá * (yêu cầu điều chỉnh, giải trình được chấp nhận…)</span>
              <textarea value={un.reason} onChange={(e) => setUn({ ...un, reason: e.target.value })} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="unlock-reason" />
            </label>
            <label className="block">
              <span className="text-[12px] text-slate-600">Mở đến hết ngày</span>
              <input type="date" value={un.until} min={todayIso()} onChange={(e) => setUn({ ...un, until: e.target.value })} className={erp.inputFull} />
            </label>
          </div>
        </WModal>
      )}
    </>
  );
};

// ==========================================================================
// Quy định & phân quyền (VTX-SX-HD-11 mục 5.4.1, 5.4.2)
// ==========================================================================
const Rules: React.FC = () => (
  <div className="grid xl:grid-cols-2 gap-3">
    <Panel title="Quy định (mục 5.4.1) — iMIS kiểm tra tự động" icon={ShieldCheck}>
      <ul className="list-disc pl-5 space-y-1.5 text-[12.5px]">
        <li>Tất cả dự án tính công theo log work trên issue (thay Tempo Timesheets).</li>
        <li>Công chốt theo tuần; kỳ tuần tách theo tháng để chốt lương đúng tháng.</li>
        <li>Chuẩn 8h/ngày, không gồm nghỉ trưa — hiện trên bảng công và KPI.</li>
        <li>Nộp bảng công tuần W muộn nhất 17:30 ngày làm việc đầu tiên tuần W+1 — hệ thống tính hạn, đánh dấu nộp muộn.</li>
        <li>Ngày làm việc cuối tháng (N) không phải thứ Sáu ⇒ kỳ cuối tháng nộp muộn nhất 17:30 ngày làm việc N+1.</li>
        <li>Task kéo dài hơn 1 ngày: cập nhật % tiến độ hoặc ghi chú khi log work.</li>
        <li>Tổng giờ log mỗi ngày không được nhỏ hơn giờ chấm công vân tay — chặn Submit nếu thiếu.</li>
        <li>Duyệt bảng công tuần W trước 17:30 ngày làm việc thứ hai tuần W+1.</li>
        <li>Duyệt bảng công tháng T trước 17:30 ngày làm việc thứ hai tháng T+1; sau đó tháng T khoá, dữ liệu chuyển HCNS tính lương.</li>
      </ul>
    </Panel>
    <Panel title="Phân quyền (mục 5.4.2)" icon={Users} noPad>
      <table className={erp.table}>
        <thead>
          <tr>
            {['Vai trò', 'Quyền', 'Phạm vi'].map((h) => (
              <th key={h} className={erp.th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[
            ['Member / User', 'Log work, sửa giờ của mình, xem bảng công của mình, Submit', 'Bản thân'],
            ['Team Lead / PM', 'Xem bảng công của team, Approve / Reject', 'Team / project phụ trách'],
            ['Project Admin', 'Gán project vào team, cập nhật nhân sự team', 'Toàn bộ project'],
            ['System Admin', 'Cấu hình chung, mở khoá kỳ chốt công (Period Unlock)', 'Toàn hệ thống'],
          ].map((r) => (
            <tr key={r[0]} className={erp.tr}>
              {r.map((c, k) => (
                <td key={k} className={`${erp.td} ${k === 0 ? 'font-semibold whitespace-nowrap' : ''}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-3 py-2 text-[12px] text-slate-600 border-t border-slate-200">
        Quy trình: <b>Log work</b> hằng ngày → <b>Submit timesheet</b> cuối kỳ → <b>Manager review</b> → Approve (khoá) hoặc Reject (sửa, nộp lại).
      </div>
    </Panel>
  </div>
);
