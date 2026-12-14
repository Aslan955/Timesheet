/**
 * iMIS Work — thành phần giao diện dùng chung: biểu tượng loại issue / ưu tiên, avatar, trạng thái, khung module
 * (tìm nhanh, tạo issue, chuông thông báo, đổi người dùng), popup chi tiết issue, hộp thoại chuyển trạng thái.
 */
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown, ArrowUp, Bell, Bookmark, Bug, CheckSquare, ChevronDown, ChevronsDown, ChevronsUp, Clock, Eye, EyeOff, FileText, Link2, ListTree, Paperclip, Pencil, Plus, Search, Send, Trash2, Upload, X, Zap,
} from 'lucide-react';
import { Btn, erp } from '../erp/Erp';
import { Modal } from '../../marcom/MarcomUi';
import { useBusinessProjects } from '../../business/BusinessProjectContext';
import {
  ACTOR_LABEL, BUG_TEMPLATE, CAUSES, CAT_LABEL, CodeKind, DEFECT_CLOSE_AT, DEFECT_LABEL, DEFECT_TYPES, DefectType, FUNC_LABEL, ISSUE_TYPES, Issue, IssueType, LINK_EN, LINK_TYPES, LinkType,
  PRIORITIES, PRIORITY_LABEL, Priority, RESOLUTIONS, ReqField, SEVERITIES, SEVERITY_DESC, SEVERITY_LABEL, Severity, StatusCat, TYPE_LABEL, Transition, WORK_PEOPLE, WProject,
  activeSprint, addDays, canEdit, catOf, childrenOfEpic, dmy, dt, estimateOf, initials, isBugType, isDone, isSub, issueOf, lockReason, loggedOf, openIssue, peopleWithFunc, projectLabel, projectOf, roleIn, ROLE_LABEL,
  setWorkUser, statusOf, subtasksOf, syncBizProjects, todayIso, transitionsFor, useOpenIssue, useWork, useWorkUser, workActions, workflowOf,
} from '../../work/workStore';
import * as workStoreRef from '../../work/workStore';

import { PagedRows } from '../erp/Paging';
// ==========================================================================
// Thông báo nhanh (toast) + hộp thoại chuyển trạng thái — store nhỏ dùng chung
// ==========================================================================
type UiState = { toast: { msg: string; kind: 'ok' | 'error' } | null; pending: { id: string; tid: string } | null; create: { projectId?: string; sprintId?: string; parentId?: string; epicId?: string; type?: IssueType } | null };
let UI: UiState = { toast: null, pending: null, create: null };
const UI_SUBS = new Set<() => void>();
const setUi = (p: Partial<UiState>) => {
  UI = { ...UI, ...p };
  UI_SUBS.forEach((f) => f());
};
const useUi = () => useSyncExternalStore((cb) => (UI_SUBS.add(cb), () => void UI_SUBS.delete(cb)), () => UI);
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export const flash = (msg: string, kind: 'ok' | 'error' = 'ok') => {
  setUi({ toast: { msg, kind } });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setUi({ toast: null }), 2800);
};
export const openCreate = (x: UiState['create'] = {}) => setUi({ create: x || {} });
/** Popup gắn vào body (nằm trên thanh tiêu đề iMIS). */
export const WModal: React.FC<React.ComponentProps<typeof Modal>> = (props) => createPortal(<Modal {...props} />, document.body);

/**
 * Yêu cầu chuyển trạng thái (kéo thẻ / chọn bước): tìm bước chuyển của workflow tới trạng thái đích, kiểm tra người thực hiện
 * (Reporter / Assignee / chức danh) và điều kiện Defect type; bước có màn chuyển (Assignee, Bug Owner, Cause, lý do…) ⇒ mở hộp thoại.
 */
export const requestTransition = (user: string, id: string, to: string, tid?: string) => {
  const s = workStoreRef.getWork();
  const i = issueOf(s, id);
  if (!i || (!tid && i.status === to)) return;
  const p = projectOf(s, i.projectId);
  const wf = workflowOf(s, p, i.type);
  const all = transitionsFor(s, i, user).filter((t) => (tid ? t.id === tid : t.to === to));
  const dest = wf.statuses.find((x) => x.id === (all[0]?.to || to));
  if (!all.length) return flash(`Workflow ${wf.name} không có bước chuyển từ "${statusOf(s, i).name}" sang "${dest?.name || to}"`, 'error');
  const t = all.find((x) => x.allowed);
  if (!t) return flash(`Không chuyển được sang "${dest?.name}": ${all[0].why}`, 'error');
  if (needsScreen(t, i)) return setUi({ pending: { id, tid: t.id } });
  workActions.transition(user, id, t.id);
  flash(`${i.key} → ${dest?.name}`);
};
/** Trường thực sự cần hỏi trên màn chuyển bước (Bug Owner / Cause / mô tả fix chỉ áp dụng Bug, Sub-Bug). */
const screenFields = (t: Transition, i: Issue) => t.require.filter((f) => (['bugOwner', 'cause', 'fixNote'].includes(f) ? isBugType(i.type) : f === 'assignee' ? !!t.assignRole || !i.assignee : true));
const needsScreen = (t: Transition, i: Issue) => screenFields(t, i).length > 0;

// ==========================================================================
// Biểu tượng
// ==========================================================================
const TYPE_ICON: Record<IssueType, { icon: React.ElementType; cls: string }> = {
  Epic: { icon: Zap, cls: 'bg-violet-600' },
  Story: { icon: Bookmark, cls: 'bg-emerald-600' },
  Task: { icon: CheckSquare, cls: 'bg-sky-600' },
  Bug: { icon: Bug, cls: 'bg-rose-600' },
  'Sub-task': { icon: ListTree, cls: 'bg-sky-500' },
  'Sub-Bug': { icon: Bug, cls: 'bg-rose-400' },
};
export const TypeIcon: React.FC<{ type: IssueType; size?: number }> = ({ type, size = 16 }) => {
  const { icon: I, cls } = TYPE_ICON[type];
  return (
    <span title={type} className={`inline-flex items-center justify-center rounded-[3px] text-white shrink-0 ${cls}`} style={{ width: size, height: size }}>
      <I size={size - 5} strokeWidth={2.6} />
    </span>
  );
};
const PRI_ICON: Record<Priority, { icon: React.ElementType; cls: string }> = {
  highest: { icon: ChevronsUp, cls: 'text-rose-600' },
  high: { icon: ArrowUp, cls: 'text-rose-500' },
  medium: { icon: ChevronDown, cls: 'text-amber-500 rotate-180' },
  low: { icon: ArrowDown, cls: 'text-sky-600' },
};
export const PriorityIcon: React.FC<{ p: Priority; withLabel?: boolean }> = ({ p, withLabel }) => {
  const { icon: I, cls } = PRI_ICON[p];
  return (
    <span className="inline-flex items-center gap-1" title={`Ưu tiên: ${PRIORITY_LABEL[p]}`}>
      <I size={15} strokeWidth={2.6} className={cls} />
      {withLabel && <span>{PRIORITY_LABEL[p]}</span>}
    </span>
  );
};
const AV_COLORS = ['bg-sky-600', 'bg-emerald-600', 'bg-violet-600', 'bg-amber-600', 'bg-rose-600', 'bg-teal-600', 'bg-indigo-600', 'bg-fuchsia-600'];
export const Avatar: React.FC<{ name: string; size?: number; title?: string }> = ({ name, size = 22, title }) =>
  name ? (
    <span title={title || name} className={`inline-flex items-center justify-center rounded-full text-white font-bold shrink-0 ${AV_COLORS[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % AV_COLORS.length]}`} style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {initials(name)}
    </span>
  ) : (
    <span title="Chưa giao" className="inline-flex items-center justify-center rounded-full border border-dashed border-slate-400 text-slate-400 shrink-0" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      ?
    </span>
  );
export const CAT_CLS: Record<StatusCat, string> = {
  todo: 'bg-slate-200 text-slate-700 border-slate-300',
  doing: 'bg-[#deebff] text-[#0747a6] border-[#b3d4ff]',
  done: 'bg-[#e3fcef] text-[#006644] border-[#abf5d1]',
};
export const StatusLozenge: React.FC<{ issue: Issue }> = ({ issue }) => {
  const s = useWork();
  const st = statusOf(s, issue);
  return <span className={`inline-flex items-center px-1.5 h-5 rounded-[3px] border text-[10.5px] font-bold uppercase tracking-wide whitespace-nowrap ${CAT_CLS[st.cat]}`}>{st.name}</span>;
};
export const IssueKey: React.FC<{ issue: Issue; strike?: boolean }> = ({ issue, strike }) => (
  <button type="button" onClick={(e) => (e.stopPropagation(), openIssue(issue.id))} className={`font-mono text-[12px] text-[#1f5fa8] hover:underline whitespace-nowrap ${strike ? 'line-through text-slate-500' : ''}`} data-testid={`key-${issue.key}`}>
    {issue.key}
  </button>
);

// ==========================================================================
// Khung module: đồng bộ project từ dự án iMIS, thanh công cụ, popup dùng chung
// ==========================================================================
export const WorkShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { projects } = useBusinessProjects();
  // B04: dự án đã cấp mã ⇒ project tương ứng
  useEffect(() => {
    syncBizProjects(
      projects
        .filter((p) => p.masterCode)
        .map((p) => ({
          masterCode: p.masterCode,
          name: p.name,
          division: p.division,
          // Mỗi mã có hiệu lực ⇒ 1 project (quy chuẩn đặt tên [Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH])
          codes: [
            { code: p.productionCode, kind: 'SX' as CodeKind, lead: p.productionPm },
            { code: p.businessCode, kind: 'KD' as CodeKind, lead: p.businessPm },
            ...(p.outsourceCodes || []).filter((o) => o.state === 'Có hiệu lực').map((o) => ({ code: o.code, kind: 'OS' as CodeKind, lead: o.pm })),
            ...(p.warranty?.state === 'Đã cấp mã' && p.warranty.code ? [{ code: p.warranty.code, kind: 'BH' as CodeKind, lead: p.warranty.pm || p.salesDirector }] : []),
          ].filter((c) => c.code),
          team: [p.businessPm, p.productionPm].filter(Boolean) as string[],
        })),
    );
  }, [projects]);
  const ui = useUi();
  return (
    <>
      {children}
      {/* Popup gắn vào body để nằm trên thanh tiêu đề iMIS */}
      {createPortal(
        <>
          <IssueModalHost />
          {ui.pending && <TransitionDialog id={ui.pending.id} tid={ui.pending.tid} onClose={() => setUi({ pending: null })} />}
          {ui.create && <CreateIssueModal init={ui.create} onClose={() => setUi({ create: null })} />}
          {ui.toast && (
            <div className={`fixed top-5 right-5 z-[140] text-white px-4 py-2.5 rounded-[4px] shadow-lg text-[12px] font-semibold max-w-md ${ui.toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`} data-testid="work-toast">
              {ui.toast.msg}
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  );
};

/** Thanh công cụ của module: tìm nhanh (F01), tạo issue, thông báo (H01), người dùng. */
export const WorkToolbar: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return s.issues.filter((i) => !i.archived && (i.key.toLowerCase() === t || `${i.key} ${i.summary}`.toLowerCase().includes(t))).sort((a, b) => (a.key.toLowerCase() === t ? -1 : b.key.toLowerCase() === t ? 1 : b.updatedAt.localeCompare(a.updatedAt))).slice(0, 8);
  }, [q, s.issues]);
  const projHits = q.trim() ? s.projects.filter((p) => `${p.key} ${p.name}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 3) : [];
  const mine = s.notifs.filter((n) => n.to === user);
  const unread = mine.filter((n) => !n.read).length;
  return (
    <div className="flex flex-wrap items-center gap-2 bg-[#0c2d57] text-white rounded-[4px] px-3 py-2">
      <span className="font-bold tracking-wide text-[13px] flex items-center gap-1.5">
        <span className="w-5 h-5 rounded-[3px] bg-[#2684ff] inline-flex items-center justify-center text-[11px]">W</span> iMIS Work
      </span>
      <div className="relative">
        <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => (setQ(e.target.value), setOpen(true))}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => e.key === 'Enter' && hits[0] && (openIssue(hits[0].id), setQ(''))}
          placeholder="Tìm mã issue (IMW-12), tiêu đề, project…"
          className="h-7 w-80 pl-7 pr-2 rounded-[3px] text-[12.5px] text-slate-800 bg-white outline-none"
          data-testid="work-search"
        />
        {open && (hits.length > 0 || projHits.length > 0) && (
          <div className="absolute left-0 top-8 z-50 w-[460px] bg-white text-slate-800 border border-slate-300 rounded-[4px] shadow-xl py-1 text-[12.5px]">
            {hits.map((i) => (
              <button key={i.id} type="button" onMouseDown={() => (openIssue(i.id), setQ(''))} className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#eaf2fc] text-left">
                <TypeIcon type={i.type} />
                <span className="font-mono text-[#1f5fa8] w-20 shrink-0">{i.key}</span>
                <span className="truncate flex-1">{i.summary}</span>
                <StatusLozenge issue={i} />
              </button>
            ))}
            {projHits.map((p) => (
              <button key={p.id} type="button" onMouseDown={() => (workStoreRef.setCurProject(p.id), onNavigate?.('Work · Dự án & Board'), setQ(''))} className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#eaf2fc] text-left border-t border-slate-100">
                <span className="text-[11px] text-slate-500 w-20 shrink-0">Project</span>
                <b>{p.key}</b> <span className="truncate">{p.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <Btn variant="primary" icon={Plus} className="h-7 !bg-[#2684ff] !border-[#2684ff]" onClick={() => openCreate({})} data-testid="work-create">
        Tạo issue
      </Btn>
      <div className="ml-auto flex items-center gap-2">
        <div className="relative">
          <button type="button" onClick={() => setBell((v) => !v)} className="relative w-8 h-7 inline-flex items-center justify-center rounded-[3px] hover:bg-white/10" title="Thông báo" data-testid="work-bell">
            <Bell size={16} />
            {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-[10px] font-bold flex items-center justify-center">{unread}</span>}
          </button>
          {bell && (
            <div className="absolute right-0 top-9 z-50 w-[400px] bg-white text-slate-800 border border-slate-300 rounded-[4px] shadow-xl text-[12.5px]" data-testid="work-notifs">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200">
                <b>Thông báo</b>
                <button type="button" className="text-[#1f5fa8] hover:underline text-[12px]" onClick={() => workActions.readNotif('all', user)}>
                  Đánh dấu đã đọc hết
                </button>
              </div>
              <div className="max-h-[360px] overflow-auto">
                {mine.slice(0, 30).map((n) => (
                  <button key={n.id} type="button" onClick={() => (workActions.readNotif(n.id, user), openIssue(n.issueId), setBell(false))} className={`w-full text-left px-3 py-2 border-b border-slate-100 hover:bg-[#eaf2fc] ${n.read ? '' : 'bg-sky-50/70'}`}>
                    <div className={n.read ? 'text-slate-600' : 'font-semibold'}>{n.text}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {dt(n.at)}
                      {n.emailed ? ' · đã gửi email' : ''}
                    </div>
                  </button>
                ))}
                {!mine.length && <div className="px-3 py-6 text-center text-slate-400">Chưa có thông báo</div>}
              </div>
            </div>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-[12px] text-slate-200">
          Đang dùng với tư cách
          <select value={user} onChange={(e) => setWorkUser(e.target.value)} className="h-7 rounded-[3px] bg-white text-slate-800 text-[12px] px-1.5 cursor-pointer" data-testid="work-user">
            {WORK_PEOPLE.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <Avatar name={user} size={26} />
      </div>
    </div>
  );
};

// ==========================================================================
// Chọn người (thành viên project)
// ==========================================================================
export const PersonSelect: React.FC<{ value: string; onChange: (v: string) => void; people: string[]; disabled?: boolean; empty?: string; testid?: string; className?: string }> = ({ value, onChange, people, disabled, empty = '— Chưa giao —', testid, className = '' }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={`${erp.inputFull} cursor-pointer ${className}`} data-testid={testid}>
    <option value="">{empty}</option>
    {[...new Set([...people, value].filter(Boolean))].map((n) => (
      <option key={n} value={n}>
        {n}
      </option>
    ))}
  </select>
);
const assignable = (p: WProject | undefined) => (p?.members || []).filter((m) => m.role !== 'viewer').map((m) => m.name);

// ==========================================================================
// Màn chuyển bước (Transition screen): Assignee theo chức danh, Bug Owner, Cause Category, lý do Reopen / Reject, Resolution
// ==========================================================================
const TransitionDialog: React.FC<{ id: string; tid: string; onClose: () => void }> = ({ id, tid, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const i = issueOf(s, id)!;
  const p = projectOf(s, i.projectId);
  const wf = workflowOf(s, p, i.type);
  const t = wf.transitions.find((x) => x.id === tid)!;
  const dest = wf.statuses.find((x) => x.id === t.to)!;
  const need = screenFields(t, i);
  const pool = t.assignRole ? peopleWithFunc(p, t.assignRole) : assignable(p);
  const [assignee, setAssignee] = useState(t.assignRole ? pool[0] || '' : i.assignee || user);
  const [resolution, setResolution] = useState(t.to === 'rejected' ? "Won't fix" : RESOLUTIONS[0]);
  const [bugOwner, setBugOwner] = useState(i.bugOwner || (t.to === 'resolved' ? i.assignee : ''));
  const [cause, setCause] = useState(i.cause);
  const [fixNote, setFixNote] = useState(i.fixNote);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const err: Partial<Record<ReqField, string>> = {
    assignee: need.includes('assignee') && !assignee ? 'Chọn người nhận' : '',
    bugOwner: need.includes('bugOwner') && !bugOwner ? 'Chọn Bug Owner' : '',
    cause: need.includes('cause') && !cause ? 'Chọn nguyên nhân gốc' : '',
    fixNote: need.includes('fixNote') && !fixNote.trim() ? 'Nhập mô tả cách fix' : '',
    reason: need.includes('reason') && reason.trim().length < 5 ? 'Nhập lý do (tối thiểu 5 ký tự)' : '',
  };
  const ok = !Object.values(err).some(Boolean);
  const go = () => {
    if (!ok) return setTried(true);
    const extra: Partial<Issue> & { reason?: string } = {};
    if (need.includes('assignee')) extra.assignee = assignee;
    if (need.includes('resolution')) extra.resolution = resolution;
    if (need.includes('bugOwner')) extra.bugOwner = bugOwner;
    if (need.includes('cause')) extra.cause = cause;
    if (need.includes('fixNote')) extra.fixNote = fixNote.trim();
    if (need.includes('reason')) extra.reason = reason.trim();
    workActions.transition(user, id, tid, extra);
    flash(`${i.key} → ${dest.name}${t.reopen ? ` · reopen lần ${i.reopenCount + 1}` : ''}`);
    onClose();
  };
  const E = (f: ReqField) => (tried && err[f] ? <span className="block text-[11px] text-rose-600">{err[f]}</span> : null);
  return (
    <Modal
      open
      onClose={onClose}
      title={`${t.name}: ${i.key} → ${dest.name}`}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={go} data-testid="tr-ok">
            {t.name}
          </Btn>
        </>
      }
    >
      <p className="text-slate-600 mb-3 text-[12px]">
        Workflow <b>{wf.name}</b> · {statusOf(s, i).name} → {dest.name}. Người thực hiện: {t.actors.map((a) => ACTOR_LABEL[a]).join(' / ')}.
      </p>
      <div className="space-y-2.5" data-testid="tr-dialog">
        {need.includes('assignee') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Assignee * {t.assignRole && <span className="text-slate-400">— giao cho {FUNC_LABEL[t.assignRole]}</span>}</span>
            <PersonSelect value={assignee} onChange={setAssignee} people={pool.length ? pool : assignable(p)} testid="tr-assignee" />
            {t.assignRole && !pool.length && <span className="block text-[11px] text-amber-700">Project chưa có thành viên chức danh {FUNC_LABEL[t.assignRole]} — chọn người khác hoặc bổ sung ở Cài đặt project.</span>}
            {E('assignee')}
          </label>
        )}
        {need.includes('fixNote') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Mô tả cách fix *</span>
            <textarea value={fixNote} onChange={(e) => setFixNote(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} placeholder="Đã sửa gì, nhánh / build nào" data-testid="tr-fix" />
            {E('fixNote')}
          </label>
        )}
        {need.includes('bugOwner') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Bug Owner * <span className="text-slate-400">— người gây ra bug{t.to === 'closed' ? '; QC rà soát lại trước khi đóng' : ''}</span></span>
            <PersonSelect value={bugOwner} onChange={setBugOwner} people={assignable(p)} empty="— Chọn —" testid="tr-owner" />
            {E('bugOwner')}
          </label>
        )}
        {need.includes('cause') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Cause Category * <span className="text-slate-400">— nguyên nhân gốc rễ</span></span>
            <select value={cause} onChange={(e) => setCause(e.target.value)} className={`${erp.inputFull} cursor-pointer`} data-testid="tr-cause">
              <option value="">— Chọn —</option>
              {CAUSES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            {E('cause')}
          </label>
        )}
        {need.includes('resolution') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Resolution *</span>
            <select value={resolution} onChange={(e) => setResolution(e.target.value)} className={`${erp.inputFull} cursor-pointer`} data-testid="tr-resolution">
              {RESOLUTIONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        )}
        {need.includes('reason') && (
          <label className="block">
            <span className="text-[12px] text-slate-600">
              {t.reopen ? 'Nguyên nhân reopen *' : 'Lý do từ chối *'}{' '}
              <span className="text-slate-400">{t.reopen ? `— lần reopen thứ ${i.reopenCount + 1}` : '— không tái hiện được, ngoài scope, duplicate…'}</span>
            </span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="tr-reason" />
            {E('reason')}
          </label>
        )}
      </div>
    </Modal>
  );
};

// ==========================================================================
// Tạo issue — trường bắt buộc theo loại (VTX-SX-HD-11 mục 5.2.3, 5.3.3), "Configure Fields"
// ==========================================================================
const CreateIssueModal: React.FC<{ init: NonNullable<UiState['create']>; onClose: () => void }> = ({ init, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const myProjects = s.projects.filter((p) => !p.archived && canEdit(p, user));
  const parent = init.parentId ? issueOf(s, init.parentId) : undefined;
  const [pid, setPid] = useState(init.projectId || parent?.projectId || myProjects[0]?.id || '');
  const p = projectOf(s, pid);
  const [type, setType] = useState<IssueType>(init.type || (parent ? 'Sub-task' : 'Task'));
  const bug = isBugType(type);
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const [reporter, setReporter] = useState(user);
  const [priority, setPriority] = useState<Priority>('medium');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const [defect, setDefect] = useState<DefectType | ''>('');
  const [epicId, setEpicId] = useState(init.epicId || '');
  const [sprintId, setSprintId] = useState(init.sprintId ?? (p ? activeSprint(s, p.id)?.id || '' : ''));
  const [points, setPoints] = useState('');
  const [est, setEst] = useState('');
  const [startDate, setStartDate] = useState('');
  const [due, setDue] = useState('');
  const [labels, setLabels] = useState('');
  const [comp, setComp] = useState('');
  const [linkKey, setLinkKey] = useState('');
  const [tried, setTried] = useState(false);
  const showAll = s.fieldPrefs[user] ?? true;
  const epics = s.issues.filter((i) => i.projectId === pid && i.type === 'Epic' && !i.archived);
  const sprints = s.sprints.filter((x) => x.projectId === pid && x.state !== 'closed');
  const linkTargets = s.issues.filter((i) => i.projectId === pid && (i.type === 'Story' || i.type === 'Task') && !i.archived);
  const linkTo = linkTargets.find((x) => x.key.toLowerCase() === linkKey.trim().toLowerCase());
  useEffect(() => {
    if (bug && !description) setDescription(BUG_TEMPLATE);
    if (!bug && description === BUG_TEMPLATE) setDescription('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bug]);
  /** Bắt buộc: Task — Summary, Reporter, Priority, Assignee, Description; Bug — thêm Defect type, Severity, Linked Issues "thuộc" Story/Task. */
  const err = {
    summary: !summary.trim() ? 'Nhập Summary' : '',
    reporter: !reporter ? 'Chọn Reporter' : '',
    assignee: type !== 'Epic' && type !== 'Story' && !assignee ? 'Chọn Assignee' : '',
    description: (type === 'Task' || type === 'Sub-task' || bug) && (!description.trim() || description.trim() === BUG_TEMPLATE.trim()) ? 'Nhập Description' : '',
    severity: bug && !severity ? 'Chọn Severity' : '',
    defect: bug && !defect ? 'Chọn Defect type' : '',
    link: type === 'Bug' && !linkTo ? 'Bug phải liên kết "thuộc" (is contained in) 1 User Story / Task' : '',
    dates: startDate && due && due < startDate ? 'Due Date phải sau Start Date' : '',
  };
  const hasErr = Object.values(err).some(Boolean);
  const E = (k: keyof typeof err) => (tried && err[k] ? <span className="block text-[11px] text-rose-600">{err[k]}</span> : null);
  const save = (again: boolean) => {
    if (!p) return;
    if (hasErr) return setTried(true);
    const i = workActions.create(user, {
      projectId: pid,
      type,
      summary: summary.trim(),
      description,
      assignee,
      reporter,
      priority,
      severity: bug ? (severity as Severity) : undefined,
      defectType: bug ? (defect as DefectType) : undefined,
      epicId: type === 'Epic' || isSub(type) ? '' : epicId,
      parentId: isSub(type) ? parent?.id || '' : '',
      sprintId: type === 'Epic' ? '' : parent?.sprintId ?? sprintId,
      points: Number(points) || undefined,
      estimateH: Number(est) || undefined,
      startDate,
      due,
      labels: labels.split(',').map((x) => x.trim()).filter(Boolean),
      components: comp ? [comp] : [],
      links: type === 'Bug' && linkTo ? [{ type: 'thuộc', issueId: linkTo.id }] : [],
    });
    i.labels.forEach((l) => workActions.addLabel(l));
    flash(`Đã tạo ${i.key}`);
    if (again) (setSummary(''), setDescription(bug ? BUG_TEMPLATE : ''), setTried(false));
    else onClose();
  };
  const L = (t: string, req?: boolean) => (
    <span className="text-[12px] text-slate-600">
      {t}
      {req && <span className="text-rose-600"> *</span>}
    </span>
  );
  const typesAllowed = ISSUE_TYPES.filter((t) => (parent ? (isBugType(parent.type) || parent.type !== 'Epic' ? isSub(t) : false) : !isSub(t)));
  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-3xl"
      title={
        <span className="flex items-center gap-3">
          {parent ? `Tạo ${type === 'Sub-Bug' ? 'Sub-Bug' : 'Sub-Task'} cho ${parent.key}` : 'Create Issue'}
          <label className="inline-flex items-center gap-1.5 text-[11.5px] font-normal text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showAll} onChange={(e) => workActions.setFieldPref(user, e.target.checked)} data-testid="ci-allfields" /> Hiện cả trường không bắt buộc (Configure Fields)
          </label>
        </span>
      }
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn onClick={() => save(true)}>Lưu & tạo tiếp</Btn>
          <Btn variant="primary" onClick={() => save(false)} data-testid="ci-save">
            Create
          </Btn>
        </>
      }
    >
      {!myProjects.length ? (
        <p className="text-rose-700">Bạn chưa là thành viên (Project Admin / Thành viên) của project nào nên không tạo được issue.</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5" data-testid="ci-form">
          <label>
            {L('Project', true)}
            <select value={pid} onChange={(e) => (setPid(e.target.value), setEpicId(''), setSprintId(activeSprint(s, e.target.value)?.id || ''), setLinkKey(''))} disabled={!!parent} className={`${erp.inputFull} cursor-pointer`} data-testid="ci-project">
              {myProjects.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.key} — {projectLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {L('Issue Type', true)}
            <select value={type} onChange={(e) => setType(e.target.value as IssueType)} className={`${erp.inputFull} cursor-pointer`} data-testid="ci-type">
              {typesAllowed.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          {bug && (
            <label className="col-span-2">
              {L('Defect type', true)}
              <div className="grid grid-cols-4 gap-1.5 mt-0.5" data-testid="ci-defect">
                {DEFECT_TYPES.map((d) => (
                  <button key={d} type="button" onClick={() => setDefect(d)} className={`text-left px-2 py-1 rounded-[3px] border text-[12px] ${defect === d ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'bg-white border-slate-300 hover:bg-slate-50'}`}>
                    {DEFECT_LABEL[d]}
                    <span className="block text-[10.5px] font-normal text-slate-500">{DEFECT_CLOSE_AT[d]}</span>
                  </button>
                ))}
              </div>
              {E('defect')}
            </label>
          )}
          <label className="col-span-2">
            {L('Summary', true)}
            <input value={summary} onChange={(e) => setSummary(e.target.value)} autoFocus className={`${erp.inputFull} ${tried && err.summary ? 'border-rose-400' : ''}`} placeholder={bug ? 'Mô tả bug' : 'Mô tả task'} data-testid="ci-summary" />
            {E('summary')}
          </label>
          <label>
            {L('Priority', true)}
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={`${erp.inputFull} cursor-pointer`} data-testid="ci-priority">
              {PRIORITIES.map((x) => (
                <option key={x} value={x}>
                  {PRIORITY_LABEL[x]}
                </option>
              ))}
            </select>
          </label>
          {bug ? (
            <label>
              {L('Severity', true)}
              <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={`${erp.inputFull} cursor-pointer`} data-testid="ci-severity">
                <option value="">— Chọn —</option>
                {SEVERITIES.map((x) => (
                  <option key={x} value={x}>
                    {SEVERITY_LABEL[x]}
                  </option>
                ))}
              </select>
              {severity && <span className="block text-[10.5px] text-slate-500">{SEVERITY_DESC[severity]}</span>}
              {E('severity')}
            </label>
          ) : (
            <span />
          )}
          <label>
            {L('Reporter', true)}
            <PersonSelect value={reporter} onChange={setReporter} people={assignable(p)} empty="— Chọn —" testid="ci-reporter" />
            {E('reporter')}
          </label>
          <label>
            {L('Assignee', type !== 'Epic' && type !== 'Story')}
            <PersonSelect value={assignee} onChange={setAssignee} people={assignable(p)} testid="ci-assignee" />
            {E('assignee')}
          </label>
          <label className="col-span-2">
            {L('Description', type === 'Task' || type === 'Sub-task' || bug)}
            {bug && <span className="text-[11px] text-slate-400"> — Env · Pre-conditions · Steps · Actual result · Expected result · kèm ảnh chụp màn hình</span>}
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={bug ? 7 : 3} className={`${erp.inputFull} h-auto py-1.5 font-mono text-[12px]`} data-testid="ci-desc" />
            {E('description')}
          </label>
          {type === 'Bug' && (
            <label className="col-span-2">
              {L('Linked Issues — is contained in (thuộc)', true)}
              <input list="ci-link-keys" value={linkKey} onChange={(e) => setLinkKey(e.target.value)} placeholder="Mã User Story / Task, VD IMW-12" className={`${erp.inputFull} ${tried && err.link ? 'border-rose-400' : ''}`} data-testid="ci-link" />
              <datalist id="ci-link-keys">
                {linkTargets.map((x) => (
                  <option key={x.id} value={x.key}>
                    {x.type} · {x.summary}
                  </option>
                ))}
              </datalist>
              {linkTo && <span className="block text-[11px] text-emerald-700">Thuộc {linkTo.type} {linkTo.key}: {linkTo.summary}</span>}
              {E('link')}
            </label>
          )}
          {showAll && (
            <>
              {type !== 'Epic' && !isSub(type) && (
                <label>
                  {L('Epic Link')}
                  <select value={epicId} onChange={(e) => setEpicId(e.target.value)} className={`${erp.inputFull} cursor-pointer`}>
                    <option value="">— Không —</option>
                    {epics.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.key} {e.summary}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {type !== 'Epic' && !parent && p?.board === 'scrum' && (
                <label>
                  {L('Sprint')}
                  <select value={sprintId} onChange={(e) => setSprintId(e.target.value)} className={`${erp.inputFull} cursor-pointer`}>
                    <option value="">Backlog</option>
                    {sprints.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {x.state === 'active' ? ' (đang chạy)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {L('Start Date')}
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={erp.inputFull} />
              </label>
              <label>
                {L('Due Date')}
                <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={erp.inputFull} />
                {E('dates')}
              </label>
              <label>
                {L('Original Estimate (giờ)')}
                <input type="number" min={0} step={0.5} value={est} onChange={(e) => setEst(e.target.value)} className={erp.inputFull} />
              </label>
              {p?.estimate === 'points' && (type === 'Story' || type === 'Task' || type === 'Bug') && (
                <label>
                  {L('Story point')}
                  <input type="number" min={0} value={points} onChange={(e) => setPoints(e.target.value)} className={erp.inputFull} />
                </label>
              )}
              <label>
                {L('Component/s')}
                <select value={comp} onChange={(e) => setComp(e.target.value)} className={`${erp.inputFull} cursor-pointer`}>
                  <option value="">None</option>
                  {(p?.components || []).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                {L('Labels (cách nhau dấu phẩy)')}
                <input value={labels} onChange={(e) => setLabels(e.target.value)} className={erp.inputFull} placeholder={s.labels.slice(0, 3).join(', ')} />
              </label>
            </>
          )}
          {tried && hasErr && <p className="col-span-2 text-[12px] text-rose-700">Các mục có dấu (*) là bắt buộc phải nhập.</p>}
        </div>
      )}
    </Modal>
  );
};
// ==========================================================================
// Chi tiết issue (popup kiểu Jira)
// ==========================================================================
const IssueModalHost: React.FC = () => {
  const id = useOpenIssue();
  const s = useWork();
  const i = id ? issueOf(s, id) : undefined;
  if (!i) return null;
  return <IssueDetail key={i.id} issue={i} />;
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[110px_1fr] items-center gap-2 min-h-8">
    <span className="text-[12px] text-slate-500">{label}</span>
    <div className="min-w-0">{children}</div>
  </div>
);
const SM = 'h-7 text-[12.5px]';

const IssueDetail: React.FC<{ issue: Issue }> = ({ issue: i }) => {
  const s = useWork();
  const user = useWorkUser();
  const p = projectOf(s, i.projectId);
  const editable = canEdit(p, user) && !i.archived;
  const up = (patch: Partial<Issue>) => editable && workActions.update(user, i.id, patch);
  const [tab, setTab] = useState<'comments' | 'history' | 'work'>('comments');
  const [editTitle, setEditTitle] = useState(false);
  const [title, setTitle] = useState(i.summary);
  const [editDesc, setEditDesc] = useState(false);
  const [desc, setDesc] = useState(i.description);
  const [comment, setComment] = useState('');
  const [editC, setEditC] = useState<{ id: string; text: string } | null>(null);
  const [wl, setWl] = useState({ date: todayIso(), hours: '2', note: '', progress: '' });
  const [linkF, setLinkF] = useState<{ type: LinkType; key: string } | null>(null);
  const [labelIn, setLabelIn] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const st = statusOf(s, i);
  const trs = transitionsFor(s, i, user);
  const subs = subtasksOf(s, i);
  const epicKids = i.type === 'Epic' ? childrenOfEpic(s, i) : [];
  const epics = s.issues.filter((x) => x.projectId === i.projectId && x.type === 'Epic' && !x.archived && x.id !== i.id);
  const sprints = s.sprints.filter((x) => x.projectId === i.projectId && (x.state !== 'closed' || x.id === i.sprintId));
  const parent = i.parentId ? issueOf(s, i.parentId) : undefined;
  const epic = i.epicId ? issueOf(s, i.epicId) : undefined;
  const logged = loggedOf(i);
  const est = p?.estimate === 'hours' ? i.estimateH || 0 : (i.points || 0) * 8;
  const close = () => openIssue('');
  const mentionList = (p?.members || []).map((m) => m.name);
  const overdue = i.due && !isDone(s, i) && i.due < todayIso();
  const doneSub = subs.filter((x) => isDone(s, x)).length;
  const onFiles = (fs: FileList | null) => {
    if (!fs || !fs.length) return;
    workActions.attach(
      user,
      i.id,
      [...fs].map((f) => ({ name: f.name, size: f.size, url: f.type.startsWith('image/') || f.type === 'application/pdf' ? URL.createObjectURL(f) : undefined, kind: f.type })),
    );
    flash(`Đã đính kèm ${fs.length} file`);
  };
  return (
    <div className="fixed inset-0 z-[115] bg-slate-900/40 flex items-start justify-center p-4 overflow-auto" onMouseDown={close}>
      <div className="bg-white w-full max-w-6xl rounded-[4px] shadow-2xl border border-slate-300 text-[13px] my-4" onMouseDown={(e) => e.stopPropagation()} data-testid="issue-detail" onPaste={(e) => editable && onFiles(e.clipboardData.files)}>
        <div className="flex items-center gap-2 px-4 h-11 border-b border-slate-200">
          <span className="text-[12px] text-slate-500">{p?.key} — {projectLabel(p)}</span>
          {epic && (
            <>
              <span className="text-slate-300">/</span>
              <button type="button" className="inline-flex items-center gap-1 text-[12px] text-[#1f5fa8] hover:underline" onClick={() => openIssue(epic.id)}>
                <TypeIcon type="Epic" size={14} /> {epic.key}
              </button>
            </>
          )}
          {parent && (
            <>
              <span className="text-slate-300">/</span>
              <button type="button" className="inline-flex items-center gap-1 text-[12px] text-[#1f5fa8] hover:underline" onClick={() => openIssue(parent.id)}>
                <TypeIcon type={parent.type} size={14} /> {parent.key}
              </button>
            </>
          )}
          <span className="text-slate-300">/</span>
          <TypeIcon type={i.type} />
          <span className="font-mono font-semibold text-slate-700">{i.key}</span>
          {i.archived && <span className="text-[11px] px-1.5 rounded bg-slate-200 text-slate-600">Đã lưu trữ</span>}
          <div className="ml-auto flex items-center gap-1">
            <button type="button" className="h-7 px-2 inline-flex items-center gap-1 rounded-[3px] hover:bg-slate-100 text-[12px] text-slate-600" onClick={() => workActions.watch(user, i.id, !i.watchers.includes(user))} title="Theo dõi: nhận thông báo khi issue thay đổi" data-testid="d-watch">
              {i.watchers.includes(user) ? <Eye size={14} className="text-[#1f5fa8]" /> : <EyeOff size={14} />} {i.watchers.length}
            </button>
            {editable && canEdit(p, user) && (
              <button
                type="button"
                className="h-7 px-2 inline-flex items-center gap-1 rounded-[3px] hover:bg-rose-50 text-[12px] text-rose-600"
                onClick={() => {
                  if (!window.confirm(`Lưu trữ ${i.key}${subs.length ? ` và ${subs.length} sub-task` : ''}? Issue lưu trữ không hiện trên board / backlog.`)) return;
                  workActions.archive(user, i.id);
                  flash(`Đã lưu trữ ${i.key}`);
                  close();
                }}
              >
                <Trash2 size={14} /> Lưu trữ
              </button>
            )}
            <button type="button" onClick={close} className="w-8 h-8 inline-flex items-center justify-center rounded-[3px] hover:bg-slate-100" data-testid="d-close">
              <X size={17} />
            </button>
          </div>
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Cột trái */}
          <div className="p-5 space-y-5 min-w-0 border-r border-slate-200">
            {editTitle ? (
              <div className="flex gap-1.5">
                <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus className={`${erp.inputFull} text-[18px] font-semibold h-10`} onKeyDown={(e) => e.key === 'Enter' && title.trim() && (up({ summary: title.trim() }), setEditTitle(false))} />
                <Btn variant="primary" onClick={() => title.trim() && (up({ summary: title.trim() }), setEditTitle(false))}>
                  Lưu
                </Btn>
                <Btn onClick={() => (setTitle(i.summary), setEditTitle(false))}>Huỷ</Btn>
              </div>
            ) : (
              <h2 className={`text-[20px] font-semibold text-slate-900 leading-snug rounded-[3px] px-1 -mx-1 ${editable ? 'hover:bg-slate-100 cursor-text' : ''}`} onClick={() => editable && setEditTitle(true)} data-testid="d-title">
                {i.summary}
              </h2>
            )}
            <div className="flex flex-wrap gap-1.5">
              {editable && !isSub(i.type) && i.type !== 'Epic' && (
                <>
                  <Btn icon={ListTree} className="h-7" onClick={() => openCreate({ parentId: i.id, projectId: i.projectId, type: 'Sub-task' })} data-testid="d-add-sub">
                    Thêm Sub-Task
                  </Btn>
                  <Btn icon={Bug} className="h-7" onClick={() => openCreate({ parentId: i.id, projectId: i.projectId, type: 'Sub-Bug' })} data-testid="d-add-subbug">
                    Thêm Sub-Bug
                  </Btn>
                </>
              )}
              {editable && (
                <Btn icon={Link2} className="h-7" onClick={() => setLinkF({ type: 'liên quan', key: '' })}>
                  Liên kết issue
                </Btn>
              )}
              {editable && (
                <Btn icon={Paperclip} className="h-7" onClick={() => fileRef.current?.click()}>
                  Đính kèm
                </Btn>
              )}
              <input ref={fileRef} type="file" multiple hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
            </div>
            <section>
              <h3 className="text-[12px] font-bold text-slate-600 mb-1">Mô tả</h3>
              {editDesc ? (
                <div className="space-y-1.5">
                  <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={7} autoFocus className={`${erp.inputFull} h-auto py-2 leading-relaxed`} />
                  <div className="flex gap-1.5">
                    <Btn variant="primary" className="h-7" onClick={() => (up({ description: desc }), setEditDesc(false))}>
                      Lưu
                    </Btn>
                    <Btn className="h-7" onClick={() => (setDesc(i.description), setEditDesc(false))}>
                      Huỷ
                    </Btn>
                  </div>
                </div>
              ) : (
                <div className={`whitespace-pre-wrap leading-relaxed rounded-[3px] px-2 py-1.5 -mx-2 min-h-[48px] ${editable ? 'hover:bg-slate-50 cursor-text' : ''} ${i.description ? 'text-slate-800' : 'text-slate-400'}`} onClick={() => editable && setEditDesc(true)}>
                  {i.description || 'Thêm mô tả…'}
                </div>
              )}
            </section>
            {i.attachments.length > 0 && (
              <section>
                <h3 className="text-[12px] font-bold text-slate-600 mb-1.5">File đính kèm ({i.attachments.length})</h3>
                <div className="flex flex-wrap gap-2">
                  {i.attachments.map((a) => (
                    <div key={a.id} className="w-40 border border-slate-200 rounded-[4px] overflow-hidden group relative">
                      <div className="h-20 bg-slate-50 flex items-center justify-center">
                        {a.url && a.kind?.startsWith('image/') ? <img src={a.url} alt={a.name} className="max-h-20 object-contain" /> : <FileText size={28} className="text-slate-400" />}
                      </div>
                      <div className="px-2 py-1 text-[11.5px] truncate" title={a.name}>
                        {a.url ? (
                          <a href={a.url} target="_blank" rel="noreferrer" className="text-[#1f5fa8] hover:underline">
                            {a.name}
                          </a>
                        ) : (
                          a.name
                        )}
                        <div className="text-slate-400">{Math.max(1, Math.round(a.size / 1024))} KB · {a.by}</div>
                      </div>
                      {editable && (
                        <button type="button" className="absolute top-1 right-1 hidden group-hover:inline-flex w-6 h-6 items-center justify-center rounded bg-white/90 text-rose-600" onClick={() => workActions.removeAttachment(user, i.id, a.id)}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
            {(subs.length > 0 || epicKids.length > 0) && (
              <section>
                <h3 className="text-[12px] font-bold text-slate-600 mb-1.5 flex items-center gap-2">
                  {i.type === 'Epic' ? `Issue trong epic (${epicKids.length})` : `Sub-task (${doneSub}/${subs.length} xong)`}
                  <span className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden max-w-[200px]">
                    <span className="block h-full bg-emerald-500" style={{ width: `${(100 * (i.type === 'Epic' ? epicKids.filter((x) => isDone(s, x)).length / Math.max(1, epicKids.length) : doneSub / Math.max(1, subs.length)))}%` }} />
                  </span>
                </h3>
                <div className="border border-slate-200 rounded-[4px] divide-y divide-slate-100">
                  {(i.type === 'Epic' ? epicKids : subs).map((x) => (
                    <div key={x.id} className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer" onClick={() => openIssue(x.id)}>
                      <TypeIcon type={x.type} size={14} />
                      <IssueKey issue={x} strike={isDone(s, x)} />
                      <span className="truncate flex-1">{x.summary}</span>
                      <PriorityIcon p={x.priority} />
                      <Avatar name={x.assignee} size={20} />
                      <StatusLozenge issue={x} />
                    </div>
                  ))}
                </div>
              </section>
            )}
            {(i.links.length > 0 || linkF) && (
              <section>
                <h3 className="text-[12px] font-bold text-slate-600 mb-1.5">Liên kết issue</h3>
                {linkF && (
                  <div className="flex items-center gap-1.5 mb-2">
                    <select value={linkF.type} onChange={(e) => setLinkF({ ...linkF, type: e.target.value as LinkType })} className={`${erp.input} ${SM} cursor-pointer`}>
                      {LINK_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t} ({LINK_EN[t]})
                        </option>
                      ))}
                    </select>
                    <input list="wk-keys" value={linkF.key} onChange={(e) => setLinkF({ ...linkF, key: e.target.value })} placeholder="Mã issue, VD IMW-3" className={`${erp.input} ${SM} w-48`} data-testid="d-link-key" />
                    <datalist id="wk-keys">
                      {s.issues.filter((x) => x.id !== i.id && !x.archived).slice(0, 300).map((x) => (
                        <option key={x.id} value={x.key}>
                          {x.summary}
                        </option>
                      ))}
                    </datalist>
                    <Btn
                      variant="primary"
                      className="h-7"
                      onClick={() => {
                        const o = s.issues.find((x) => x.key.toLowerCase() === linkF.key.trim().toLowerCase());
                        if (!o || o.id === i.id) return flash('Không tìm thấy mã issue', 'error');
                        workActions.link(user, i.id, linkF.type, o.id);
                        setLinkF(null);
                      }}
                    >
                      Liên kết
                    </Btn>
                    <Btn className="h-7" onClick={() => setLinkF(null)}>
                      Huỷ
                    </Btn>
                  </div>
                )}
                <div className="border border-slate-200 rounded-[4px] divide-y divide-slate-100">
                  {i.links.map((l) => {
                    const o = issueOf(s, l.issueId);
                    return o ? (
                      <div key={l.issueId} className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50">
                        <span className="text-[11.5px] text-slate-500 w-28 shrink-0" title={LINK_EN[l.type]}>{l.type}</span>
                        <TypeIcon type={o.type} size={14} />
                        <IssueKey issue={o} strike={isDone(s, o)} />
                        <span className="truncate flex-1">{o.summary}</span>
                        <StatusLozenge issue={o} />
                        {editable && (
                          <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => workActions.unlink(i.id, o.id)}>
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    ) : null;
                  })}
                </div>
              </section>
            )}
            <section>
              <div className="flex items-center gap-1 border-b border-slate-200 mb-3">
                {(
                  [
                    ['comments', `Bình luận (${i.comments.length})`],
                    ['history', `Lịch sử (${i.history.length})`],
                    ['work', `Log work (${logged} giờ)`],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setTab(k)} className={`h-8 px-3 -mb-px border-b-2 text-[12.5px] ${tab === k ? 'border-[#1f5fa8] text-[#1f5fa8] font-semibold' : 'border-transparent text-slate-600 hover:text-slate-900'}`} data-testid={`d-tab-${k}`}>
                    {l}
                  </button>
                ))}
              </div>
              {tab === 'comments' && (
                <div className="space-y-3">
                  {editable && (
                    <div className="flex gap-2">
                      <Avatar name={user} size={28} />
                      <div className="flex-1 space-y-1.5">
                        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Thêm bình luận… gõ @ để nhắc tên thành viên" className={`${erp.inputFull} h-auto py-1.5`} data-testid="d-comment" />
                        {/@[^\s]*$/.test(comment) && (
                          <div className="flex flex-wrap gap-1">
                            {mentionList
                              .filter((n) => n.toLowerCase().includes(comment.split('@').pop()!.toLowerCase()))
                              .slice(0, 6)
                              .map((n) => (
                                <button key={n} type="button" className="px-2 h-6 rounded-full bg-sky-50 border border-sky-200 text-[11.5px] text-sky-800 hover:bg-sky-100" onClick={() => setComment(comment.replace(/@[^\s]*$/, `@${n} `))}>
                                  @{n}
                                </button>
                              ))}
                          </div>
                        )}
                        <Btn variant="primary" icon={Send} className="h-7" disabled={!comment.trim()} onClick={() => (workActions.comment(user, i.id, comment.trim()), setComment(''), flash('Đã gửi bình luận'))} data-testid="d-comment-send">
                          Gửi
                        </Btn>
                      </div>
                    </div>
                  )}
                  {[...i.comments].reverse().map((c) => (
                    <div key={c.id} className="flex gap-2">
                      <Avatar name={c.by} size={28} />
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px]">
                          <b>{c.by}</b> <span className="text-slate-400">{dt(c.at)}{c.edited ? ' · đã sửa' : ''}</span>
                        </div>
                        {editC?.id === c.id ? (
                          <div className="space-y-1 mt-1">
                            <textarea value={editC.text} onChange={(e) => setEditC({ ...editC, text: e.target.value })} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
                            <div className="flex gap-1">
                              <Btn variant="primary" className="h-6 text-[11.5px]" onClick={() => (workActions.editComment(user, i.id, c.id, editC.text), setEditC(null))}>
                                Lưu
                              </Btn>
                              <Btn className="h-6 text-[11.5px]" onClick={() => setEditC(null)}>
                                Huỷ
                              </Btn>
                            </div>
                          </div>
                        ) : (
                          <div className="whitespace-pre-wrap mt-0.5">
                            {c.text.split(/(@[A-ZÀ-Ỹa-zà-ỹĐđ]+(?: [A-ZÀ-ỸĐ][a-zà-ỹđ]+)*)/g).map((part, k) =>
                              part.startsWith('@') ? (
                                <span key={k} className="text-[#1f5fa8] bg-sky-50 rounded px-0.5">
                                  {part}
                                </span>
                              ) : (
                                part
                              ),
                            )}
                          </div>
                        )}
                        {c.by === user && editC?.id !== c.id && (
                          <div className="flex gap-2 text-[11.5px] text-slate-500 mt-0.5">
                            <button type="button" className="hover:underline" onClick={() => setEditC({ id: c.id, text: c.text })}>
                              Sửa
                            </button>
                            <button type="button" className="hover:underline" onClick={() => window.confirm('Xoá bình luận này?') && workActions.deleteComment(user, i.id, c.id)}>
                              Xoá
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {!i.comments.length && <p className="text-slate-400 text-[12px]">Chưa có bình luận</p>}
                </div>
              )}
              {tab === 'history' && (
                <table className={erp.table} data-testid="d-history">
                  <tbody>
                    <PagedRows rows={[...i.history].reverse()} render={(h, k) => (
                      <tr key={k} className={erp.tr}>
                        <td className={`${erp.td} whitespace-nowrap text-slate-500 w-36`}>{dt(h.at)}</td>
                        <td className={`${erp.td} whitespace-nowrap w-36`}>{h.by}</td>
                        <td className={`${erp.td} whitespace-nowrap font-semibold w-28`}>{h.field}</td>
                        <td className={erp.td}>
                          {h.from && <span className="text-slate-500 line-through mr-1">{h.from}</span>}
                          {h.from && '→ '}
                          {h.to}
                        </td>
                      </tr>
                    )} />
                  </tbody>
                </table>
              )}
              {tab === 'work' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-[4px] px-3 py-2 text-[12px]">
                    <Clock size={14} className="mt-0.5 shrink-0" />
                    <span>
                      Giờ ghi ở đây <b>tự vào bảng công (Timesheet)</b> của người log theo kỳ tuần — thay Tempo. Chuẩn 8h/ngày; kỳ đã Submit / đã duyệt hoặc tháng đã khoá thì không sửa được. Task kéo dài hơn 1 ngày: cập nhật % tiến độ hoặc ghi chú phần đã làm.
                    </span>
                  </div>
                  {editable && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label>
                        <span className="block text-[11.5px] text-slate-500">Ngày</span>
                        <input type="date" value={wl.date} max={todayIso()} onChange={(e) => setWl({ ...wl, date: e.target.value })} className={`${erp.input} ${SM}`} />
                      </label>
                      <label>
                        <span className="block text-[11.5px] text-slate-500">Số giờ</span>
                        <input type="number" min={0.25} step={0.25} max={24} value={wl.hours} onChange={(e) => setWl({ ...wl, hours: e.target.value })} className={`${erp.input} ${SM} w-20 text-right`} data-testid="d-wl-hours" />
                      </label>
                      <label>
                        <span className="block text-[11.5px] text-slate-500">% tiến độ</span>
                        <input type="number" min={0} max={100} step={10} value={wl.progress} onChange={(e) => setWl({ ...wl, progress: e.target.value })} className={`${erp.input} ${SM} w-20 text-right`} placeholder={i.progress != null ? String(i.progress) : ''} data-testid="d-wl-progress" />
                      </label>
                      <label className="flex-1 min-w-[180px]">
                        <span className="block text-[11.5px] text-slate-500">Nội dung</span>
                        <input value={wl.note} onChange={(e) => setWl({ ...wl, note: e.target.value })} placeholder="Đã làm gì" className={`${erp.inputFull} ${SM}`} />
                      </label>
                      <Btn
                        variant="success"
                        icon={Clock}
                        className="h-7"
                        onClick={() => {
                          const h = Number(wl.hours);
                          if (!(h > 0 && h <= 24)) return flash('Số giờ từ 0,25 đến 24', 'error');
                          const pr = wl.progress === '' ? undefined : Number(wl.progress);
                          if (pr != null && !(pr >= 0 && pr <= 100)) return flash('% tiến độ từ 0 đến 100', 'error');
                          const err = workActions.logWork(user, i.id, { date: wl.date, hours: h, note: wl.note, progress: pr });
                          if (err) return flash(err, 'error');
                          setWl({ ...wl, note: '', progress: '' });
                          flash(`Đã log ${h} giờ vào bảng công kỳ ${dmy(workStoreRef.periodOf(wl.date).start)}–${dmy(workStoreRef.periodOf(wl.date).end)}`);
                        }}
                        data-testid="d-wl-save"
                      >
                        Log work
                      </Btn>
                    </div>
                  )}
                  <table className={erp.table}>
                    <thead>
                      <tr>
                        {['Ngày', 'Người log', 'Giờ', '% tiến độ', 'Nội dung', 'Bảng công', ''].map((h, k) => (
                          <th key={k} className={erp.th}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <PagedRows rows={[...i.worklogs].sort((a, b) => b.date.localeCompare(a.date))} render={(w) => (
                        <tr key={w.id} className={erp.tr}>
                          <td className={`${erp.td} whitespace-nowrap`}>{dmy(w.date)}</td>
                          <td className={erp.td}>{w.by}</td>
                          <td className={`${erp.td} ${erp.num}`}>{w.hours}</td>
                          <td className={`${erp.td} ${erp.num}`}>{w.progress != null ? `${w.progress}%` : ''}</td>
                          <td className={erp.td}>{w.note}</td>
                          <td className={`${erp.td} text-[11.5px] whitespace-nowrap`}>
                            {(() => {
                              const pr = workStoreRef.periodOf(w.date);
                              const sh = workStoreRef.sheetOf(s, w.by, pr);
                              return <span className={sh.status === 'approved' ? 'text-emerald-700' : sh.status === 'rejected' ? 'text-rose-700' : 'text-slate-600'}>Kỳ {dmy(pr.start).slice(0, 5)}–{dmy(pr.end).slice(0, 5)} · {workStoreRef.SHEET_LABEL[sh.status]}</span>;
                            })()}
                          </td>
                          <td className={`${erp.td} text-center`}>
                            {w.by === user && (
                              <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => {
                                const err = workActions.deleteWorklog(user, i.id, w.id);
                                if (err) flash(err, 'error');
                              }}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </td>
                        </tr>
                      )} />
                      {!i.worklogs.length && (
                        <tr>
                          <td colSpan={7} className={`${erp.td} text-center text-slate-400 py-3`}>
                            Chưa log work
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
          {/* Cột phải */}
          <div className="p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <select
                value={i.status}
                onChange={(e) => requestTransition(user, i.id, '', e.target.value)}
                disabled={!editable}
                className={`h-8 px-2 rounded-[3px] border font-bold text-[12px] uppercase cursor-pointer ${CAT_CLS[st.cat]}`}
                data-testid="d-status"
              >
                <option value={i.status}>{st.name}</option>
                {trs.map((t) => (
                  <option key={t.id} value={t.id} disabled={!t.allowed} title={t.why}>
                    {t.name} → {workflowOf(s, p, i.type).statuses.find((z) => z.id === t.to)?.name}
                    {t.allowed ? '' : ` (${t.why})`}
                  </option>
                ))}
              </select>
              {i.resolution && <span className="text-[12px] text-emerald-700">✓ {i.resolution}</span>}
            </div>
            <div className="text-[11px] text-slate-400 -mt-1">Workflow: {workflowOf(s, p, i.type).name}</div>
            <div className="bg-white border border-slate-200 rounded-[4px] p-3 space-y-1">
              <Field label="Assignee">
                <div className="flex items-center gap-1.5">
                  <Avatar name={i.assignee} />
                  <PersonSelect value={i.assignee} onChange={(v) => up({ assignee: v })} people={assignable(p)} disabled={!editable} className={SM} testid="d-assignee" />
                </div>
                {editable && i.assignee !== user && assignable(p).includes(user) && (
                  <button type="button" className="text-[11.5px] text-[#1f5fa8] hover:underline" onClick={() => up({ assignee: user })}>
                    Giao cho tôi
                  </button>
                )}
              </Field>
              <Field label="Reporter">
                <div className="flex items-center gap-1.5">
                  <Avatar name={i.reporter} />
                  <span>{i.reporter}</span>
                </div>
              </Field>
              <Field label="Priority">
                <div className="flex items-center gap-1.5">
                  <PriorityIcon p={i.priority} />
                  <select value={i.priority} onChange={(e) => up({ priority: e.target.value as Priority })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                    {PRIORITIES.map((x) => (
                      <option key={x} value={x}>
                        {PRIORITY_LABEL[x]}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Issue Type">
                <select value={i.type} onChange={(e) => up({ type: e.target.value as IssueType })} disabled={!editable || i.type === 'Epic'} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                  {ISSUE_TYPES.filter((t) => (isSub(i.type) ? isSub(t) : i.type === 'Epic' ? t === 'Epic' : !isSub(t) && t !== 'Epic')).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </Field>
              {i.type !== 'Epic' && i.type !== 'Sub-task' && (
                <Field label="Epic Link">
                  <select value={i.epicId} onChange={(e) => up({ epicId: e.target.value })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                    <option value="">— Không —</option>
                    {epics.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.key} {e.summary}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {p?.board === 'scrum' && i.type !== 'Epic' && (
                <Field label="Sprint">
                  <select value={i.sprintId} onChange={(e) => editable && workActions.move(user, i.id, e.target.value)} disabled={!editable || !!i.parentId} className={`${erp.inputFull} ${SM} cursor-pointer`} data-testid="d-sprint">
                    <option value="">Backlog</option>
                    {sprints.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {x.state === 'active' ? ' (đang chạy)' : x.state === 'closed' ? ' (đã đóng)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={p?.estimate === 'hours' ? 'Ước lượng (giờ)' : 'Story point'}>
                <input
                  type="number"
                  min={0}
                  defaultValue={(p?.estimate === 'hours' ? i.estimateH : i.points) ?? ''}
                  disabled={!editable}
                  onBlur={(e) => up(p?.estimate === 'hours' ? { estimateH: Number(e.target.value) || undefined } : { points: Number(e.target.value) || undefined })}
                  className={`${erp.inputFull} ${SM} w-24`}
                  data-testid="d-points"
                />
              </Field>
              {p?.estimate !== 'hours' && (
                <Field label="Original Estimate">
                  <input type="number" min={0} step={0.5} defaultValue={i.estimateH ?? ''} disabled={!editable} onBlur={(e) => up({ estimateH: Number(e.target.value) || undefined })} className={`${erp.inputFull} ${SM} w-24`} placeholder="giờ" />
                </Field>
              )}
              <Field label="Start Date">
                <input type="date" value={i.startDate} disabled={!editable} onChange={(e) => up({ startDate: e.target.value })} className={`${erp.inputFull} ${SM}`} />
              </Field>
              <Field label="Due Date">
                <input type="date" value={i.due} disabled={!editable} onChange={(e) => up({ due: e.target.value })} className={`${erp.inputFull} ${SM} ${overdue ? 'text-rose-700 font-semibold border-rose-300' : ''}`} />
              </Field>
              <Field label="Labels">
                <div className="flex flex-wrap items-center gap-1">
                  {i.labels.map((l) => (
                    <span key={l} className="inline-flex items-center gap-0.5 px-1.5 h-5 rounded-[3px] bg-slate-200 text-[11.5px]">
                      {l}
                      {editable && (
                        <button type="button" onClick={() => up({ labels: i.labels.filter((x) => x !== l) })}>
                          <X size={10} />
                        </button>
                      )}
                    </span>
                  ))}
                  {editable && (
                    <input
                      list="wk-labels"
                      value={labelIn}
                      onChange={(e) => setLabelIn(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && labelIn.trim()) {
                          const l = labelIn.trim().toLowerCase().replace(/\s+/g, '-');
                          up({ labels: [...new Set([...i.labels, l])] });
                          workActions.addLabel(l);
                          setLabelIn('');
                        }
                      }}
                      placeholder="+ nhãn"
                      className={`${erp.input} h-6 text-[11.5px] w-24`}
                    />
                  )}
                  <datalist id="wk-labels">
                    {s.labels.map((l) => (
                      <option key={l} value={l} />
                    ))}
                  </datalist>
                </div>
              </Field>
              <Field label="Component/s">
                <select value={i.components[0] || ''} onChange={(e) => up({ components: e.target.value ? [e.target.value] : [] })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                  <option value="">— Không —</option>
                  {(p?.components || []).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              {(p?.versions.length || 0) > 0 && (
                <Field label="Fix Version">
                  <select value={i.fixVersion} onChange={(e) => up({ fixVersion: e.target.value })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                    <option value="">— Không —</option>
                    {p!.versions.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name}
                        {v.released ? ' (đã phát hành)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            {isBugType(i.type) && (
              <div className="bg-white border border-rose-200 rounded-[4px] p-3 space-y-1" data-testid="d-bug">
                <div className="text-[11px] font-bold uppercase text-rose-700 mb-1">Thông tin Bug</div>
                <Field label="Defect type">
                  <select value={i.defectType || ''} onChange={(e) => up({ defectType: e.target.value as DefectType })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`} title={i.defectType ? DEFECT_CLOSE_AT[i.defectType] : ''}>
                    <option value="">—</option>
                    {DEFECT_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {DEFECT_LABEL[d]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Severity">
                  <select value={i.severity || ''} onChange={(e) => up({ severity: e.target.value as Severity })} disabled={!editable} className={`${erp.inputFull} ${SM} cursor-pointer`}>
                    <option value="">—</option>
                    {SEVERITIES.map((x) => (
                      <option key={x} value={x}>
                        {SEVERITY_LABEL[x]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Bug Owner">
                  <span className={i.bugOwner ? '' : 'text-slate-400'}>{i.bugOwner || 'Nhập khi Resolve'}</span>
                </Field>
                <Field label="Cause Category">
                  <span className={`text-[12px] ${i.cause ? '' : 'text-slate-400'}`}>{i.cause || 'Nhập khi Resolve'}</span>
                </Field>
                <Field label="Số lần reopen">
                  <span className={`font-bold ${i.reopenCount ? 'text-rose-700' : 'text-slate-500'}`} data-testid="d-reopen">
                    {i.reopenCount}
                  </span>
                </Field>
                {i.reopens.length > 0 && (
                  <ul className="text-[11.5px] text-slate-600 list-disc pl-4">
                    {i.reopens.map((r, k) => (
                      <li key={k}>
                        Lần {k + 1} ({dmy(r.at)}, {r.by}): {r.reason}
                      </li>
                    ))}
                  </ul>
                )}
                {i.fixNote && <div className="text-[11.5px] text-slate-600">Cách fix: {i.fixNote}</div>}
              </div>
            )}
            {!isBugType(i.type) && i.reopenCount > 0 && (
              <div className="bg-white border border-amber-200 rounded-[4px] p-3 text-[12px]">
                Số lần reopen: <b className="text-rose-700">{i.reopenCount}</b>
                <ul className="text-[11.5px] text-slate-600 list-disc pl-4 mt-1">
                  {i.reopens.map((r, k) => (
                    <li key={k}>
                      Lần {k + 1}: {r.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {i.rejectReason && i.status === 'rejected' && <div className="bg-white border border-slate-200 rounded-[4px] p-3 text-[12px]">Lý do Reject: {i.rejectReason}</div>}
            <div className="bg-white border border-slate-200 rounded-[4px] p-3">
              <div className="text-[12px] text-slate-500 mb-1 flex justify-between">
                <span>Theo dõi thời gian{i.progress != null ? ` · tiến độ ${i.progress}%` : ''}</span>
                <span>
                  {logged} giờ đã log{est ? ` / ${est} giờ ước lượng` : ''}
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div className={`h-full ${est && logged > est ? 'bg-amber-500' : 'bg-[#2684ff]'}`} style={{ width: `${est ? Math.min(100, (100 * logged) / est) : logged ? 100 : 0}%` }} />
              </div>
              {p?.estimate !== 'hours' && <div className="text-[11px] text-slate-400 mt-1">Quy đổi 1 story point ≈ 8 giờ để so sánh.</div>}
            </div>
            <div className="text-[11.5px] text-slate-500 space-y-0.5 px-1">
              <div>Tạo: {dt(i.createdAt)}</div>
              <div>Cập nhật: {dt(i.updatedAt)}</div>
              {i.resolvedAt && <div>Hoàn thành: {dt(i.resolvedAt)}</div>}
              <div>Người theo dõi: {i.watchers.join(', ') || '—'}</div>
              {!editable && <div className="text-amber-700 mt-1">Bạn đang ở quyền {roleIn(p, user) ? ROLE_LABEL[roleIn(p, user) as 'viewer'] : 'không thuộc project'} — chỉ xem.</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Dòng issue rút gọn (dùng trong danh sách). */
export const IssueRow: React.FC<{ issue: Issue; right?: React.ReactNode; dense?: boolean }> = ({ issue: x, right, dense }) => {
  const s = useWork();
  const p = projectOf(s, x.projectId);
  const epic = x.epicId ? issueOf(s, x.epicId) : undefined;
  return (
    <div className={`flex items-center gap-2 px-2.5 ${dense ? 'py-1' : 'py-1.5'} hover:bg-[#eaf2fc] cursor-pointer`} onClick={() => openIssue(x.id)}>
      <TypeIcon type={x.type} size={15} />
      <IssueKey issue={x} strike={isDone(s, x)} />
      <span className="truncate flex-1 min-w-0">{x.summary}</span>
      {epic && <span className="hidden md:inline px-1.5 rounded-[3px] bg-violet-100 text-violet-800 text-[11px] font-semibold truncate max-w-[160px]">{epic.summary}</span>}
      {x.due && !isDone(s, x) && <span className={`text-[11px] whitespace-nowrap ${x.due < todayIso() ? 'text-rose-700 font-semibold' : x.due <= addDays(todayIso(), 2) ? 'text-amber-700' : 'text-slate-500'}`}>{dmy(x.due)}</span>}
      <StatusLozenge issue={x} />
      <PriorityIcon p={x.priority} />
      <span className="w-6 text-right text-[11.5px] text-slate-500 tabular-nums">{estimateOf(p, x) || ''}</span>
      <Avatar name={x.assignee} size={20} />
      {right}
    </div>
  );
};

