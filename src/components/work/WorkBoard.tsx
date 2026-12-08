/**
 * iMIS Work — Board và Backlog theo đối tượng Board (như Jira Agile board, cấu hình theo board của công ty):
 *  Board: cột gộp nhiều trạng thái, WIP tối thiểu / tối đa, swimlane (Story / người nhận / Epic / ưu tiên tuỳ chỉnh),
 *         quick filter cấu hình được, màu thẻ, số ngày trong cột, gắn cờ, ẩn việc xong quá hạn (Kanban).
 *  Backlog Scrum: sprint đang chạy + các sprint lên lịch trước + backlog; kéo thả, chọn nhiều issue, Version / Epic,
 *         lên lịch nhiều sprint 1 tuần, sửa / xoá sprint, bắt đầu / hoàn thành sprint.
 *  Kanban backlog: "Đã chọn lên board" và "Backlog", kéo để chọn việc đưa lên cột To Do.
 */
import React, { useRef, useState, useSyncExternalStore } from 'react';
import { CalendarClock, CalendarPlus, CheckCircle2, ChevronDown, ChevronRight, Flag, MoreHorizontal, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import { Btn, erp } from '../erp/Erp';
import {
  BOARD_EST_UNIT, Issue, Priority, ST, Sprint, StatusCat, WBoard, activeSprint, addDays, boardActiveSprint, boardEstimate, boardIssues, boardSprints, canAdminBoard, canEdit, catOf, daysBetween, daysInStatus, dmy, isDone, issueOf, mondayOf, openIssue, projectOf, qfMatch, statusOf, subtasksOf, todayIso, transitionsFor, useWork, useWorkUser, workActions, workflowOf,
} from '../../work/workStore';
import { Avatar, CAT_CLS, IssueKey, IssueRow, PriorityIcon, StatusLozenge, TypeIcon, WModal, flash, openCreate, requestTransition } from './workUi';

// ==========================================================================
// Board đang chọn (dùng chung giữa màn Board, Backlog và tab trong project)
// ==========================================================================
let CUR_BOARD = '';
const CB_SUBS = new Set<() => void>();
export const setCurBoard = (id: string) => ((CUR_BOARD = id), CB_SUBS.forEach((f) => f()));
export const useCurBoard = () => useSyncExternalStore((cb) => (CB_SUBS.add(cb), () => void CB_SUBS.delete(cb)), () => CUR_BOARD);

// ==========================================================================
// Màu thẻ, quick filter
// ==========================================================================
const PALETTE = ['#2684ff', '#36b37e', '#ff991f', '#6554c0', '#00b8d9', '#de350b', '#8777d9', '#57d9a3', '#ffc400', '#ff5630'];
const hash = (x: string) => [...x].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const PRI_COLOR: Record<Priority, string> = { highest: '#de350b', high: '#ff7452', medium: '#ffab00', low: '#36b37e' };
const TYPE_COLOR: Record<string, string> = { Epic: '#6554c0', Story: '#36b37e', Task: '#2684ff', 'Sub-task': '#4bade8', Bug: '#de350b', 'Sub-Bug': '#ff7452' };
export const cardColor = (b: WBoard, i: Issue) =>
  b.cardColor === 'assignee' ? (i.assignee ? PALETTE[hash(i.assignee) % PALETTE.length] : '#c1c7d0') : b.cardColor === 'priority' ? PRI_COLOR[i.priority] : b.cardColor === 'type' ? TYPE_COLOR[i.type] || '#c1c7d0' : '';

/** Áp quick filter đang bật (AND như Jira) + ô tìm + lọc người. */
const useBoardFilter = (b: WBoard) => {
  const s = useWork();
  const user = useWorkUser();
  const [active, setActive] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const apply = (xs: Issue[]) =>
    xs
      .filter((i) => b.quickFilters.filter((f) => active.includes(f.id)).every((f) => qfMatch(s, f, i, user)))
      .filter((i) => !people.length || people.includes(i.assignee))
      .filter((i) => !q.trim() || `${i.key} ${i.summary}`.toLowerCase().includes(q.trim().toLowerCase()));
  return { active, setActive, q, setQ, people, setPeople, apply };
};
type BF = ReturnType<typeof useBoardFilter>;
const FilterBar: React.FC<{ b: WBoard; f: BF; assignees: string[]; placeholder: string; right?: React.ReactNode }> = ({ b, f, assignees, placeholder, right }) => {
  const [more, setMore] = useState(false);
  const SHOW = 8;
  const list = more ? b.quickFilters : b.quickFilters.slice(0, SHOW);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]" data-testid="filter-bar">
      <span className="relative">
        <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={f.q} onChange={(e) => f.setQ(e.target.value)} placeholder={placeholder} className={`${erp.input} h-7 w-44 pl-7`} />
      </span>
      <span className="flex -space-x-1">
        {assignees.slice(0, 10).map((a) => (
          <button key={a} type="button" onClick={() => f.setPeople((xs) => (xs.includes(a) ? xs.filter((x) => x !== a) : [...xs, a]))} className={`rounded-full ring-2 ${f.people.includes(a) ? 'ring-[#2684ff] z-10' : 'ring-white'}`} title={`Lọc: ${a}`}>
            <Avatar name={a} size={26} />
          </button>
        ))}
      </span>
      <span className="text-slate-400 ml-1">Quick filter:</span>
      {list.map((qf) => {
        const on = f.active.includes(qf.id);
        return (
          <button
            key={qf.id}
            type="button"
            onClick={() => f.setActive((xs) => (on ? xs.filter((x) => x !== qf.id) : [...xs, qf.id]))}
            className={`h-7 px-2.5 rounded-[3px] border whitespace-nowrap ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}
            data-testid={`qf-${qf.id}`}
          >
            {qf.name}
          </button>
        );
      })}
      {b.quickFilters.length > SHOW && (
        <button type="button" className="h-7 px-2 text-[#1f5fa8] hover:underline" onClick={() => setMore(!more)}>
          {more ? 'Thu gọn' : `+${b.quickFilters.length - SHOW} bộ lọc`}
        </button>
      )}
      {(f.active.length > 0 || f.people.length > 0) && (
        <button type="button" className="h-7 px-2 text-slate-500 hover:text-rose-600" onClick={() => (f.setActive([]), f.setPeople([]))}>
          Bỏ lọc
        </button>
      )}
      {right && <span className="ml-auto flex items-center gap-1.5">{right}</span>}
    </div>
  );
};

// ==========================================================================
// Board (Scrum: sprint đang chạy; Kanban: luồng liên tục)
// ==========================================================================
export const BoardView: React.FC<{ b: WBoard; onBacklog?: () => void }> = ({ b, onBacklog }) => {
  const s = useWork();
  const user = useWorkUser();
  const sp = b.type === 'scrum' ? boardActiveSprint(s, b) : undefined;
  const f = useBoardFilter(b);
  const [drag, setDragS] = useState('');
  const dragRef = useRef('');
  const setDrag = (id: string) => ((dragRef.current = id), setDragS(id));
  const [over, setOver] = useState('');
  const [quick, setQuick] = useState('');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const p0 = projectOf(s, b.projects[0]);
  const editable = b.projects.some((pid) => canEdit(projectOf(s, pid), user));
  const base = boardIssues(s, b);
  const items = f.apply(base).sort((a, c) => a.rank - c.rank);
  const cols = b.columns;
  const colOf = (i: Issue) => cols.find((c) => c.statuses.includes(i.status))?.id || '';
  const unmapped = items.filter((i) => !colOf(i)).length;
  const counted = (xs: Issue[]) => (b.constraint === 'countNoSub' ? xs.filter((i) => !i.parentId) : xs).length;
  const inBacklog = b.type === 'kanban' && b.kanbanBacklog ? boardIssues(s, b, 'all').filter((i) => !i.parentId && catOf(s, i) === 'todo' && !i.kanbanSel).length : 0;
  // ---- swimlane ----
  const epicOf = (i: Issue) => i.epicId || (i.parentId && issueOf(s, i.parentId)?.epicId) || '';
  type Lane = { key: string; title: React.ReactNode; filter: (i: Issue) => boolean; parent?: Issue };
  let lanes: Lane[];
  if (b.swimlane === 'story') {
    const parents = [...new Set<string>(items.filter((i) => i.parentId).map((i) => i.parentId))].map((id) => issueOf(s, id)!).filter(Boolean).sort((a, c) => a.rank - c.rank);
    const pids = new Set(parents.map((x) => x.id));
    lanes = [
      ...parents.map((pa) => ({ key: pa.id, parent: pa, title: null, filter: (i: Issue) => i.parentId === pa.id })),
      { key: '_other', title: 'Các issue khác', filter: (i: Issue) => !i.parentId && !pids.has(i.id) },
    ];
  } else if (b.swimlane === 'priority') {
    const used = new Set<string>(b.lanes.flatMap((l) => l.priorities));
    lanes = [...b.lanes.map((l) => ({ key: l.name, title: <span>{l.name}</span>, filter: (i: Issue) => l.priorities.includes(i.priority) })), { key: '_else', title: 'Còn lại', filter: (i: Issue) => !used.has(i.priority) }];
  } else if (b.swimlane === 'assignee')
    lanes = [...new Set<string>(items.map((i) => i.assignee))].sort().map((a) => ({ key: a || '_', title: <span className="flex items-center gap-1.5"><Avatar name={a} size={20} /> {a || 'Chưa giao'}</span>, filter: (i: Issue) => i.assignee === a }));
  else if (b.swimlane === 'epic')
    lanes = [...new Set<string>(items.map(epicOf))].map((e) => {
      const ep = e ? issueOf(s, e) : undefined;
      return { key: e || '_', title: ep ? <span className="flex items-center gap-1.5"><TypeIcon type="Epic" size={14} /> {ep.key} {ep.summary}</span> : 'Không thuộc epic', filter: (i: Issue) => epicOf(i) === e };
    });
  else lanes = [{ key: 'all', title: '', filter: () => true }];
  const drop = (colId: string, e?: React.DragEvent) => {
    const i = issueOf(s, dragRef.current || drag || e?.dataTransfer.getData('text/plain') || '');
    setOver('');
    setDrag('');
    if (!i || colOf(i) === colId) return;
    if (!canEdit(projectOf(s, i.projectId), user)) return flash('Bạn chỉ có quyền xem project này', 'error');
    const col = cols.find((c) => c.id === colId)!;
    const opts = transitionsFor(s, i, user).filter((t) => col.statuses.includes(t.to));
    if (!opts.length) return flash(`${workflowOf(s, projectOf(s, i.projectId), i.type).name}: không có bước chuyển từ "${statusOf(s, i).name}" sang cột "${col.name}"`, 'error');
    const t = opts.find((x) => x.allowed);
    if (!t) return flash(`Không chuyển được: ${opts[0].why}`, 'error');
    requestTransition(user, i.id, '', t.id);
  };
  const quickCreate = () => {
    if (!quick.trim() || !p0) return;
    const i = workActions.create(user, { projectId: p0.id, type: 'Task', summary: quick.trim(), sprintId: sp?.id || '', kanbanSel: b.type === 'kanban' ? true : undefined });
    setQuick('');
    flash(`Đã tạo ${i.key}`);
  };
  if (b.type === 'scrum' && !sp)
    return (
      <div className="bg-white border border-slate-300 rounded-[4px] p-8 text-center text-slate-500">
        Board <b>{b.name}</b> chưa có sprint đang chạy. Vào <button type="button" className="text-[#1f5fa8] font-semibold hover:underline" onClick={onBacklog}>Backlog</button> để bắt đầu sprint.
      </div>
    );
  const pts = (xs: Issue[]) => xs.filter((i) => !i.parentId).reduce((t, i) => t + boardEstimate(s, b, i), 0);
  return (
    <div className="space-y-2" data-testid={`board-${b.id}`}>
      {sp && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-white border border-slate-300 rounded-[4px] px-3 py-2 text-[12.5px]">
          <b className="text-[14px] text-[#1e3a5f]">{sp.name}</b>
          <span className="text-slate-600">{sp.goal}</span>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <CalendarClock size={13} /> {dmy(sp.start)} – {dmy(sp.end)} · còn {Math.max(0, daysBetween(todayIso(), sp.end))} ngày
          </span>
          {b.estimation !== 'none' && (
            <span className="ml-auto text-slate-500">
              {pts(base.filter((i) => isDone(s, i)))}/{pts(base)} {BOARD_EST_UNIT[b.estimation]} xong
            </span>
          )}
        </div>
      )}
      {b.type === 'kanban' && b.kanbanBacklog && (
        <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-300 rounded-[4px] px-3 py-1.5 text-[12.5px]">
          <b className="text-[#1e3a5f]">{b.name}</b>
          <span className="text-slate-500">
            Kanban backlog: <b>{inBacklog}</b> issue chờ chọn
          </span>
          {onBacklog && (
            <button type="button" className="text-[#1f5fa8] font-semibold hover:underline" onClick={onBacklog}>
              Mở Kanban backlog →
            </button>
          )}
          {b.doneCutoff > 0 && <span className="ml-auto text-slate-400">Ẩn việc đã xong quá {b.doneCutoff} ngày{b.unreleasedOnly ? ' · chỉ version chưa phát hành' : ''}</span>}
        </div>
      )}
      <FilterBar b={b} f={f} assignees={[...new Set(base.map((i) => i.assignee).filter(Boolean))]} placeholder="Tìm trên board" />
      <div className="overflow-x-auto">
        <div className="min-w-max xl:min-w-0">
          <div className="flex gap-2 sticky top-0 z-10">
            {cols.map((c) => {
              const n = counted(items.filter((i) => colOf(i) === c.id));
              const useLim = b.constraint !== 'none';
              const overMax = useLim && !!c.max && n > c.max;
              const underMin = useLim && !!c.min && n < c.min;
              return (
                <div key={c.id} className={`flex-1 min-w-[170px] px-2.5 py-1.5 rounded-t-[4px] text-[11.5px] font-bold uppercase tracking-wide flex items-center justify-between gap-1 ${overMax ? 'bg-rose-100 text-rose-800' : underMin ? 'bg-amber-100 text-amber-800' : 'bg-[#ebecf0] text-slate-600'}`} data-testid={`col-${c.id}`}>
                  <span title={c.statuses.map((x) => ST[x as keyof typeof ST]?.name || x).join(', ')}>
                    {c.name} <span className="font-normal">{n}</span>
                  </span>
                  {useLim && (c.min || c.max) ? (
                    <span className={`normal-case font-semibold ${overMax || underMin ? '' : 'text-slate-400'}`} title={b.constraint === 'countNoSub' ? 'Đếm số issue, không tính sub-task' : 'Đếm số issue'}>
                      {c.min ? `Min ${c.min}` : ''}
                      {c.min && c.max ? ' · ' : ''}
                      {c.max ? `Max ${c.max}` : ''}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          {lanes.map((ln) => {
            const laneItems = items.filter(ln.filter);
            if (b.swimlane !== 'none' && !laneItems.length && ln.key !== '_other') return null;
            const closed = fold[ln.key];
            return (
              <div key={ln.key} data-testid={`lane-${ln.key}`}>
                {b.swimlane !== 'none' && (
                  <div role="button" tabIndex={0} onClick={() => setFold((x) => ({ ...x, [ln.key]: !closed }))} className="w-full flex items-center gap-1.5 px-1 pt-3 pb-1 text-[12.5px] font-semibold text-slate-700 text-left cursor-pointer select-none">
                    {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    {ln.parent ? (
                      <span className="flex items-center gap-1.5 min-w-0" onClick={(e) => (e.stopPropagation(), openIssue(ln.parent!.id))}>
                        <TypeIcon type={ln.parent.type} size={14} />
                        <IssueKey issue={ln.parent} />
                        <span className="truncate">{ln.parent.summary}</span>
                        <StatusLozenge issue={ln.parent} />
                      </span>
                    ) : (
                      ln.title
                    )}
                    <span className="text-slate-400 font-normal">({laneItems.length})</span>
                  </div>
                )}
                {!closed && (
                  <div className="flex gap-2">
                    {cols.map((c, ci) => {
                      const cards = laneItems.filter((i) => colOf(i) === c.id);
                      const key = `${ln.key}|${c.id}`;
                      return (
                        <div
                          key={c.id}
                          onDragOver={(e) => (e.preventDefault(), setOver(key))}
                          onDragLeave={() => setOver((o) => (o === key ? '' : o))}
                          onDrop={(e) => (e.preventDefault(), drop(c.id, e))}
                          className={`flex-1 min-w-[170px] bg-[#f4f5f7] ${b.swimlane === 'none' ? 'min-h-[60vh]' : 'min-h-[70px]'} p-1.5 space-y-1.5 ${over === key ? 'ring-2 ring-[#4c9aff] bg-[#e9f2ff]' : ''} rounded-b-[4px]`}
                          data-testid={`drop-${c.id}`}
                        >
                          {cards.map((i) => (
                            <Card key={i.id} i={i} b={b} onDrag={setDrag} draggable={canEdit(projectOf(s, i.projectId), user)} />
                          ))}
                          {ci === 0 && editable && (b.swimlane === 'none' || ln.key === lanes[lanes.length - 1].key) && (
                            <input value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && quickCreate()} placeholder="+ Tạo nhanh (Enter)" className="w-full h-8 px-2 text-[12.5px] rounded-[3px] border border-transparent hover:border-slate-300 focus:border-[#4c9aff] bg-transparent focus:bg-white outline-none" data-testid="quick-create" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-[11.5px] text-slate-500">
        Kéo thẻ sang cột khác để chuyển trạng thái theo workflow (kiểm tra người thực hiện, Defect type, màn chuyển bước). Giới hạn cột: {b.constraint === 'none' ? 'không áp dụng' : b.constraint === 'countNoSub' ? 'đếm số issue, không tính sub-task' : 'đếm số issue'}; đỏ = vượt Max, vàng = dưới Min.
        {unmapped > 0 && ` ${unmapped} issue ở trạng thái chưa gán cột nên không hiện — gán trong Cấu hình board › Cột.`}
      </p>
    </div>
  );
};

const Card: React.FC<{ i: Issue; b: WBoard; onDrag: (id: string) => void; draggable: boolean }> = ({ i, b, onDrag, draggable }) => {
  const s = useWork();
  const user = useWorkUser();
  const subs = subtasksOf(s, i);
  const epic = i.epicId ? issueOf(s, i.epicId) : i.parentId ? issueOf(s, issueOf(s, i.parentId)?.epicId || '') : undefined;
  const parent = i.parentId && b.swimlane !== 'story' ? issueOf(s, i.parentId) : undefined;
  const done = isDone(s, i);
  const color = cardColor(b, i);
  const est = boardEstimate(s, b, i);
  const days = b.daysInColumn && !done ? daysInStatus(i) : 0;
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => (e.dataTransfer.setData('text/plain', i.id), (e.dataTransfer.effectAllowed = 'move'), onDrag(i.id))}
      onClick={() => openIssue(i.id)}
      className={`group relative rounded-[3px] shadow-[0_1px_1px_rgba(9,30,66,0.25)] p-2 pl-2.5 cursor-pointer space-y-1.5 ${i.flagged ? 'bg-[#fffae6] hover:bg-[#fff0b3]' : 'bg-white hover:bg-[#f4f5f7]'}`}
      style={color ? { boxShadow: `inset 4px 0 0 ${color}, 0 1px 1px rgba(9,30,66,0.25)` } : undefined}
      data-testid={`card-${i.key}`}
    >
      {draggable && (
        <button type="button" className={`absolute right-1 top-1 p-0.5 rounded ${i.flagged ? 'text-rose-600' : 'text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600'}`} title={i.flagged ? 'Bỏ cờ' : 'Gắn cờ (đang vướng)'} onClick={(e) => (e.stopPropagation(), workActions.toggleFlag(user, i.id))} data-testid={`flag-${i.key}`}>
          <Flag size={12} fill={i.flagged ? 'currentColor' : 'none'} />
        </button>
      )}
      {parent && <div className="text-[10.5px] text-slate-500 truncate pr-4">↳ {parent.key} {parent.summary}</div>}
      <div className={`text-[13px] leading-snug pr-4 ${done ? 'text-slate-500' : 'text-slate-800'}`}>{i.summary}</div>
      <div className="flex flex-wrap gap-1">
        {epic && <span className="px-1.5 rounded-[3px] bg-violet-100 text-violet-800 text-[10.5px] font-bold uppercase truncate max-w-[200px]">{epic.summary}</span>}
        {i.fixVersion && <span className="px-1.5 rounded-[3px] bg-sky-50 text-sky-800 border border-sky-200 text-[10.5px]">{i.fixVersion}</span>}
        {i.labels.map((l) => (
          <span key={l} className="px-1.5 rounded-[3px] bg-slate-100 text-slate-600 text-[10.5px]">
            {l}
          </span>
        ))}
        {i.due && !done && <span className={`px-1.5 rounded-[3px] text-[10.5px] ${i.due < todayIso() ? 'bg-rose-100 text-rose-800 font-bold' : i.due <= addDays(todayIso(), 2) ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>Hạn {dmy(i.due).slice(0, 5)}</span>}
      </div>
      <div className="flex items-center gap-1.5">
        <TypeIcon type={i.type} size={15} />
        <span className={`font-mono text-[11.5px] ${done ? 'line-through text-slate-400' : 'text-slate-500'}`}>{i.key}</span>
        {subs.length > 0 && <span className="text-[10.5px] text-slate-500">{subs.filter((x) => isDone(s, x)).length}/{subs.length}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {est > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-slate-200 text-[10.5px] font-bold text-slate-700 inline-flex items-center justify-center">{est}</span>}
          <PriorityIcon p={i.priority} />
          <Avatar name={i.assignee} size={22} />
        </span>
      </div>
      {days > 0 && (
        <div className="flex items-center gap-0.5" title={`${days} ngày ở trạng thái hiện tại`}>
          {Array.from({ length: Math.min(days, 8) }, (_, k) => (
            <span key={k} className={`w-1.5 h-1.5 rounded-full ${days > 5 ? 'bg-rose-400' : days > 2 ? 'bg-amber-400' : 'bg-slate-300'}`} />
          ))}
          <span className="text-[10px] text-slate-400 ml-1">{days} ngày</span>
        </div>
      )}
    </div>
  );
};

// ==========================================================================
// Bảng Version / Epic bên trái Backlog
// ==========================================================================
const PlanPanel: React.FC<{ b: WBoard; ver: string; setVer: (v: string) => void; epic: string; setEpic: (v: string) => void; canCreate: boolean }> = ({ b, ver, setVer, epic, setEpic, canCreate }) => {
  const s = useWork();
  const [tab, setTab] = useState<'epic' | 'version'>('epic');
  const epics = s.issues.filter((i) => b.projects.includes(i.projectId) && i.type === 'Epic' && !i.archived);
  const versions = b.projects.flatMap((pid) => projectOf(s, pid)?.versions.map((v) => ({ ...v, pid })) || []);
  return (
    <div className="bg-white border border-slate-300 rounded-[4px] self-start">
      <div className="flex border-b border-slate-200 text-[11.5px] font-bold uppercase">
        {(['version', 'epic'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`flex-1 py-2 ${tab === t ? 'text-[#0747a6] border-b-2 border-[#0747a6]' : 'text-slate-500 hover:bg-slate-50'}`} data-testid={`plan-${t}`}>
            {t === 'version' ? `Version (${versions.length})` : `Epic (${epics.length})`}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => (tab === 'epic' ? setEpic('') : setVer(''))} className={`w-full text-left px-3 py-1.5 text-[12.5px] ${(tab === 'epic' ? !epic : !ver) ? 'bg-[#deebff] font-semibold' : 'hover:bg-slate-50'}`}>
        Tất cả issue
      </button>
      {tab === 'epic' && (
        <>
          {epics.map((e) => {
            const kids = s.issues.filter((x) => x.epicId === e.id && !x.archived);
            const done = kids.filter((x) => isDone(s, x)).length;
            return (
              <div key={e.id} className={`px-3 py-1.5 cursor-pointer ${epic === e.id ? 'bg-[#deebff]' : 'hover:bg-slate-50'}`} onClick={() => setEpic(epic === e.id ? '' : e.id)}>
                <div className="flex items-center gap-1.5 text-[12.5px]">
                  <TypeIcon type="Epic" size={14} />
                  <span className="truncate flex-1">{e.summary}</span>
                  <button type="button" className="text-[11px] text-[#1f5fa8]" onClick={(ev) => (ev.stopPropagation(), openIssue(e.id))}>
                    {e.key}
                  </button>
                </div>
                <div className="h-1 bg-slate-200 rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${kids.length ? (100 * done) / kids.length : 0}%` }} />
                </div>
                <div className="text-[10.5px] text-slate-400 mt-0.5">
                  {done}/{kids.length} issue xong
                </div>
              </div>
            );
          })}
          {canCreate && (
            <button type="button" className="w-full text-left px-3 py-1.5 text-[12px] text-[#1f5fa8] hover:bg-slate-50 flex items-center gap-1" onClick={() => openCreate({ projectId: b.projects[0], type: 'Epic' })}>
              <Plus size={13} /> Tạo epic
            </button>
          )}
        </>
      )}
      {tab === 'version' &&
        versions.map((v) => {
          const xs = s.issues.filter((i) => i.projectId === v.pid && i.fixVersion === v.name && !i.archived);
          const done = xs.filter((x) => isDone(s, x)).length;
          return (
            <div key={`${v.pid}-${v.name}`} className={`px-3 py-1.5 cursor-pointer ${ver === v.name ? 'bg-[#deebff]' : 'hover:bg-slate-50'}`} onClick={() => setVer(ver === v.name ? '' : v.name)} data-testid={`ver-${v.name}`}>
              <div className="flex items-center gap-1.5 text-[12.5px]">
                <b className="flex-1">{v.name}</b>
                {v.released ? <span className="text-[10px] px-1 rounded bg-emerald-100 text-emerald-800">Đã phát hành</span> : <span className="text-[10.5px] text-slate-400">{v.date ? dmy(v.date) : ''}</span>}
              </div>
              <div className="h-1 bg-slate-200 rounded-full mt-1 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${xs.length ? (100 * done) / xs.length : 0}%` }} />
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                {done}/{xs.length} issue xong
              </div>
            </div>
          );
        })}
      {tab === 'version' && !versions.length && <p className="px-3 py-3 text-[12px] text-slate-400">Chưa có version. Thêm ở Cài đặt project › Component & Version.</p>}
    </div>
  );
};

// ==========================================================================
// Chọn nhiều issue (Backlog)
// ==========================================================================
const useSelection = () => {
  const [sel, setSel] = useState<string[]>([]);
  const toggle = (id: string) => setSel((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  return { sel, setSel, toggle };
};
const RowCheck: React.FC<{ on: boolean; onChange: () => void; testid: string }> = ({ on, onChange, testid }) => (
  <input type="checkbox" checked={on} onChange={onChange} onClick={(e) => e.stopPropagation()} className="ml-2 shrink-0 cursor-pointer" data-testid={testid} />
);

// ==========================================================================
// Backlog Scrum
// ==========================================================================
export const BacklogView: React.FC<{ b: WBoard }> = ({ b }) => {
  const s = useWork();
  const user = useWorkUser();
  const p0 = projectOf(s, b.projects[0]);
  const editable = b.projects.some((pid) => canEdit(projectOf(s, pid), user));
  const admin = canAdminBoard(s, b, user);
  const f = useBoardFilter(b);
  const { sel, setSel, toggle } = useSelection();
  const [drag, setDragS] = useState('');
  const dragRef = useRef('');
  const setDrag = (id: string) => ((dragRef.current = id), setDragS(id));
  const [over, setOver] = useState('');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [start, setStart] = useState<Sprint | null>(null);
  const [complete, setComplete] = useState<Sprint | null>(null);
  const [edit, setEdit] = useState<Sprint | null>(null);
  const [plan, setPlan] = useState(false);
  const [menu, setMenu] = useState('');
  const [quick, setQuick] = useState<Record<string, string>>({});
  const [epicF, setEpicF] = useState('');
  const [verF, setVerF] = useState('');
  const sprints = boardSprints(s, b)
    .filter((x) => x.state !== 'closed')
    .sort((a, c) => (a.state === 'active' ? -1 : c.state === 'active' ? 1 : (a.start || '9999').localeCompare(c.start || '9999') || a.name.localeCompare(c.name, 'vi', { numeric: true })));
  const all = s.issues.filter((i) => b.projects.includes(i.projectId) && !i.archived && i.type !== 'Epic' && !i.parentId);
  const rows = (sid: string) =>
    f
      .apply(all.filter((i) => i.sprintId === sid))
      .filter((i) => !epicF || i.epicId === epicF)
      .filter((i) => !verF || i.fixVersion === verF)
      .filter((i) => sid || !isDone(s, i))
      .sort((a, c) => a.rank - c.rank);
  const pts = (xs: Issue[]) => xs.reduce((t, i) => t + boardEstimate(s, b, i), 0);
  const unit = BOARD_EST_UNIT[b.estimation];
  const dropOn = (sid: string, beforeId?: string) => {
    const id = dragRef.current || drag;
    setDrag('');
    setOver('');
    if (!id || !editable) return;
    if (sel.includes(id) && sel.length > 1) {
      workActions.moveMany(user, sel, sid);
      setSel([]);
      flash(`Đã chuyển ${sel.length} issue`);
    } else workActions.move(user, id, sid, beforeId);
  };
  const section = (sid: string, sp?: Sprint) => {
    const list = rows(sid);
    const byCat = (c: StatusCat) => pts(list.filter((i) => catOf(s, i) === c));
    const open = !fold[sid || 'backlog'];
    const allSel = list.length > 0 && list.every((i) => sel.includes(i.id));
    return (
      <div
        key={sid || 'backlog'}
        className={`bg-white border rounded-[4px] ${over === `sec-${sid}` ? 'border-[#4c9aff] ring-2 ring-[#4c9aff]/40' : 'border-slate-300'}`}
        onDragOver={(e) => (e.preventDefault(), setOver(`sec-${sid}`))}
        onDrop={() => dropOn(sid)}
        data-testid={`sec-${sp ? sp.name : 'Backlog'}`}
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#f4f5f7] border-b border-slate-200 rounded-t-[4px]">
          <button type="button" onClick={() => setFold((x) => ({ ...x, [sid || 'backlog']: open }))} className="text-slate-500">
            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          {editable && <input type="checkbox" checked={allSel} onChange={() => setSel((xs) => (allSel ? xs.filter((x) => !list.some((i) => i.id === x)) : [...new Set<string>([...xs, ...list.map((i) => i.id)])]))} title="Chọn tất cả" />}
          <b className="text-[13px]">{sp ? sp.name : 'Backlog'}</b>
          {sp?.state === 'active' && <span className="px-1.5 rounded-[3px] bg-[#deebff] text-[#0747a6] text-[10.5px] font-bold uppercase">Đang chạy</span>}
          {sp?.start && (
            <span className="text-[12px] text-slate-500">
              {dmy(sp.start)} – {dmy(sp.end)}
            </span>
          )}
          <span className="text-[12px] text-slate-500">({list.length} issue)</span>
          {sp?.goal && <span className="text-[12px] text-slate-600 italic truncate max-w-[360px]">{sp.goal}</span>}
          <span className="ml-auto flex items-center gap-1">
            {b.estimation !== 'none' &&
              (['todo', 'doing', 'done'] as StatusCat[]).map((c) => (
                <span key={c} className={`min-w-[22px] h-5 px-1 rounded-full border text-[11px] font-bold inline-flex items-center justify-center ${CAT_CLS[c]}`} title={`${unit} ${c === 'todo' ? 'chưa làm' : c === 'doing' ? 'đang làm' : 'đã xong'}`}>
                  {byCat(c)}
                </span>
              ))}
            {sp?.state === 'future' && admin && (
              <Btn
                icon={Play}
                className="h-7 ml-1"
                disabled={!!activeSprint(s, sp.projectId) || !list.length}
                title={activeSprint(s, sp.projectId) ? 'Đang có sprint chạy — hoàn thành sprint đó trước' : !list.length ? 'Sprint chưa có issue' : 'Bắt đầu sprint'}
                onClick={() => setStart(sp)}
                data-testid={`start-${sp.name}`}
              >
                Bắt đầu sprint
              </Btn>
            )}
            {sp?.state === 'active' && admin && (
              <Btn variant="primary" icon={CheckCircle2} className="h-7 ml-1" onClick={() => setComplete(sp)} data-testid="complete-sprint">
                Hoàn thành sprint
              </Btn>
            )}
            {sp && admin && (
              <span className="relative">
                <button type="button" className="h-7 w-7 inline-flex items-center justify-center rounded hover:bg-slate-200 text-slate-500" onClick={() => setMenu(menu === sp.id ? '' : sp.id)} data-testid={`menu-${sp.name}`}>
                  <MoreHorizontal size={15} />
                </button>
                {menu === sp.id && (
                  <span className="absolute right-0 top-8 z-20 w-40 bg-white border border-slate-300 rounded shadow-lg py-1 text-[12.5px]" onMouseLeave={() => setMenu('')}>
                    <button type="button" className="w-full text-left px-3 py-1.5 hover:bg-slate-50 flex items-center gap-1.5" onClick={() => (setEdit(sp), setMenu(''))} data-testid="sp-edit">
                      <Pencil size={12} /> Sửa sprint
                    </button>
                    {sp.state === 'future' && (
                      <button
                        type="button"
                        className="w-full text-left px-3 py-1.5 hover:bg-rose-50 text-rose-600 flex items-center gap-1.5"
                        onClick={() => (workActions.deleteSprint(user, sp.id), setMenu(''), flash(`Đã xoá ${sp.name}${list.length ? `, ${list.length} issue về Backlog` : ''}`))}
                        data-testid="sp-delete"
                      >
                        <Trash2 size={12} /> Xoá sprint
                      </button>
                    )}
                  </span>
                )}
              </span>
            )}
          </span>
        </div>
        {open && (
          <div className="divide-y divide-slate-100">
            {list.map((i) => (
              <div
                key={i.id}
                draggable={editable}
                onDragStart={(e) => (e.dataTransfer.setData('text/plain', i.id), setDrag(i.id))}
                onDragOver={(e) => (e.preventDefault(), e.stopPropagation(), setOver(`row-${i.id}`))}
                onDrop={(e) => (e.stopPropagation(), dropOn(sid, i.id))}
                className={`flex items-center ${sel.includes(i.id) ? 'bg-[#deebff]' : ''} ${over === `row-${i.id}` && drag !== i.id ? 'border-t-2 border-[#4c9aff]' : ''}`}
                data-testid={`bl-${i.key}`}
              >
                {editable && <RowCheck on={sel.includes(i.id)} onChange={() => toggle(i.id)} testid={`sel-${i.key}`} />}
                <div className="flex-1 min-w-0">
                  <IssueRow
                    issue={i}
                    right={
                      <>
                        {i.flagged && <Flag size={12} className="text-rose-600" fill="currentColor" />}
                        {i.fixVersion && <span className="hidden lg:inline px-1.5 rounded-[3px] bg-sky-50 text-sky-800 border border-sky-200 text-[10.5px]">{i.fixVersion}</span>}
                      </>
                    }
                  />
                </div>
              </div>
            ))}
            {!list.length && <div className="px-3 py-4 text-center text-[12px] text-slate-400 border-2 border-dashed border-slate-200 m-2 rounded">{sp ? 'Kéo issue từ backlog vào đây để lên kế hoạch sprint' : 'Backlog trống'}</div>}
            {editable && p0 && (
              <div className="px-2 py-1">
                <input
                  value={quick[sid] || ''}
                  onChange={(e) => setQuick((x) => ({ ...x, [sid]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !(quick[sid] || '').trim()) return;
                    const n = workActions.create(user, { projectId: sp?.projectId || p0.id, type: 'Story', summary: quick[sid].trim(), sprintId: sid, epicId: epicF, fixVersion: verF });
                    setQuick((x) => ({ ...x, [sid]: '' }));
                    flash(`Đã tạo ${n.key}`);
                  }}
                  placeholder="+ Tạo issue (Enter)"
                  className="w-full h-8 px-2 text-[12.5px] rounded-[3px] border border-transparent hover:border-slate-300 focus:border-[#4c9aff] outline-none"
                  data-testid={`bl-quick-${sp ? sp.name : 'Backlog'}`}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  const targets = sprints.filter((x) => x.state !== 'closed');
  return (
    <div className="grid lg:grid-cols-[230px_minmax(0,1fr)] gap-3">
      <PlanPanel b={b} ver={verF} setVer={setVerF} epic={epicF} setEpic={setEpicF} canCreate={editable} />
      <div className="space-y-2.5 min-w-0">
        <FilterBar
          b={b}
          f={f}
          assignees={[...new Set(all.filter((i) => !isDone(s, i)).map((i) => i.assignee).filter(Boolean))]}
          placeholder="Tìm trong backlog"
          right={
            admin && (
              <>
                <Btn icon={CalendarPlus} className="h-7" onClick={() => setPlan(true)} data-testid="plan-sprints">
                  Lên lịch sprint
                </Btn>
                <Btn icon={Plus} className="h-7" onClick={() => p0 && (workActions.createSprint(user, p0.id), flash('Đã tạo sprint mới'))} data-testid="create-sprint">
                  Tạo sprint
                </Btn>
              </>
            )
          }
        />
        {(epicF || verF) && (
          <div className="flex gap-1.5 text-[12px]">
            {epicF && (
              <span className="px-2 h-6 inline-flex items-center rounded bg-violet-100 text-violet-800">
                Epic: {issueOf(s, epicF)?.summary}
                <button type="button" className="ml-1" onClick={() => setEpicF('')}>
                  ×
                </button>
              </span>
            )}
            {verF && (
              <span className="px-2 h-6 inline-flex items-center rounded bg-sky-100 text-sky-800">
                Version: {verF}
                <button type="button" className="ml-1" onClick={() => setVerF('')}>
                  ×
                </button>
              </span>
            )}
          </div>
        )}
        {sel.length > 0 && (
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-[#0747a6] text-white rounded-[4px] px-3 py-1.5 text-[12.5px]" data-testid="sel-bar">
            <b>Đã chọn {sel.length} issue</b>
            <span>Chuyển tới</span>
            <select
              value=""
              onChange={(e) => {
                if (e.target.value === '-') return;
                const to = e.target.value === '_bl' ? '' : e.target.value;
                workActions.moveMany(user, sel, to);
                flash(`Đã chuyển ${sel.length} issue sang ${to ? s.sprints.find((x) => x.id === to)?.name : 'Backlog'}`);
                setSel([]);
              }}
              className="h-7 rounded-[3px] text-slate-800 px-1 cursor-pointer"
              data-testid="sel-move"
            >
              <option value="-">— Chọn sprint —</option>
              {targets.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              <option value="_bl">Backlog</option>
            </select>
            {sel.length === 1 && (
              <>
                <button type="button" className="h-7 px-2 rounded-[3px] bg-white/15 hover:bg-white/25" onClick={() => (workActions.rankEdge(user, sel[0], 'top'), setSel([]))} data-testid="sel-top">
                  Lên đầu
                </button>
                <button type="button" className="h-7 px-2 rounded-[3px] bg-white/15 hover:bg-white/25" onClick={() => (workActions.rankEdge(user, sel[0], 'bottom'), setSel([]))}>
                  Xuống cuối
                </button>
              </>
            )}
            <button type="button" className="h-7 px-2 rounded-[3px] bg-white/15 hover:bg-white/25" onClick={() => sel.forEach((id) => workActions.toggleFlag(user, id))}>
              Gắn / bỏ cờ
            </button>
            <button type="button" className="ml-auto h-7 px-2 rounded-[3px] hover:bg-white/15" onClick={() => setSel([])}>
              Bỏ chọn
            </button>
          </div>
        )}
        {sprints.map((sp) => section(sp.id, sp))}
        {section('')}
        <p className="text-[11.5px] text-slate-500">
          Kéo issue để sắp thứ tự ưu tiên (Rank) hoặc chuyển giữa sprint và backlog; tick nhiều issue rồi kéo hoặc chọn "Chuyển tới". Số trên đầu mỗi sprint: {unit || 'issue'} chưa làm / đang làm / đã xong. "Lên lịch sprint" tạo sẵn nhiều sprint liên tiếp (như sprint 1 tuần của
          board công ty). Chỉ quản trị board / project được tạo, sửa, bắt đầu, hoàn thành sprint.
        </p>
      </div>
      {start && <StartSprintModal sp={start} b={b} count={rows(start.id).length} points={pts(rows(start.id))} onClose={() => setStart(null)} />}
      {complete && <CompleteSprintModal sp={complete} b={b} onClose={() => setComplete(null)} />}
      {edit && <SprintModal sp={edit} onClose={() => setEdit(null)} />}
      {plan && p0 && <PlanSprintsModal b={b} pid={p0.id} onClose={() => setPlan(false)} />}
    </div>
  );
};

// ==========================================================================
// Kanban backlog
// ==========================================================================
export const KanbanBacklogView: React.FC<{ b: WBoard }> = ({ b }) => {
  const s = useWork();
  const user = useWorkUser();
  const p0 = projectOf(s, b.projects[0]);
  const editable = b.projects.some((pid) => canEdit(projectOf(s, pid), user));
  const f = useBoardFilter(b);
  const { sel, setSel, toggle } = useSelection();
  const [drag, setDragS] = useState('');
  const dragRef = useRef('');
  const setDrag = (id: string) => ((dragRef.current = id), setDragS(id));
  const [over, setOver] = useState('');
  const [epicF, setEpicF] = useState('');
  const [verF, setVerF] = useState('');
  const [quick, setQuick] = useState('');
  const todo = boardIssues(s, b, 'all').filter((i) => !i.parentId && catOf(s, i) === 'todo');
  const list = (on: boolean) =>
    f
      .apply(todo.filter((i) => !!i.kanbanSel === on))
      .filter((i) => !epicF || i.epicId === epicF)
      .filter((i) => !verF || i.fixVersion === verF)
      .sort((a, c) => a.rank - c.rank);
  const firstCol = b.columns[0]?.name || 'To Do';
  const dropOn = (on: boolean, beforeId?: string) => {
    const id = dragRef.current || drag;
    setDrag('');
    setOver('');
    if (!id || !editable) return;
    const ids = sel.includes(id) && sel.length > 1 ? sel : [id];
    ids.forEach((x) => workActions.setKanbanSel(user, x, on, ids.length === 1 ? beforeId || '' : undefined));
    if (ids.length > 1) setSel([]);
  };
  const section = (on: boolean) => {
    const xs = list(on);
    const key = on ? 'sel' : 'bl';
    return (
      <div className={`bg-white border rounded-[4px] ${over === key ? 'border-[#4c9aff] ring-2 ring-[#4c9aff]/40' : 'border-slate-300'}`} onDragOver={(e) => (e.preventDefault(), setOver(key))} onDrop={() => dropOn(on)} data-testid={`kb-${key}`}>
        <div className="flex items-center gap-2 px-3 py-2 bg-[#f4f5f7] border-b border-slate-200 rounded-t-[4px]">
          <b className="text-[13px]">{on ? `Đã chọn lên board — cột ${firstCol}` : 'Backlog'}</b>
          <span className="text-[12px] text-slate-500">({xs.length} issue)</span>
          {on && <span className="text-[11.5px] text-slate-400">Hiện trên board Kanban, chờ người nhận bắt đầu làm</span>}
        </div>
        <div className="divide-y divide-slate-100">
          {xs.map((i) => (
            <div
              key={i.id}
              draggable={editable}
              onDragStart={(e) => (e.dataTransfer.setData('text/plain', i.id), setDrag(i.id))}
              onDragOver={(e) => (e.preventDefault(), e.stopPropagation(), setOver(`row-${i.id}`))}
              onDrop={(e) => (e.stopPropagation(), dropOn(on, i.id))}
              className={`flex items-center ${sel.includes(i.id) ? 'bg-[#deebff]' : ''} ${over === `row-${i.id}` && drag !== i.id ? 'border-t-2 border-[#4c9aff]' : ''}`}
              data-testid={`kb-${i.key}`}
            >
              {editable && <RowCheck on={sel.includes(i.id)} onChange={() => toggle(i.id)} testid={`ksel-${i.key}`} />}
              <div className="flex-1 min-w-0">
                <IssueRow issue={i} />
              </div>
            </div>
          ))}
          {!xs.length && <div className="px-3 py-4 text-center text-[12px] text-slate-400 border-2 border-dashed border-slate-200 m-2 rounded">{on ? 'Kéo issue từ Backlog lên đây để đưa lên board' : 'Backlog trống'}</div>}
          {editable && !on && p0 && (
            <div className="px-2 py-1">
              <input
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !quick.trim()) return;
                  const n = workActions.create(user, { projectId: p0.id, type: 'Task', summary: quick.trim(), epicId: epicF, fixVersion: verF });
                  setQuick('');
                  flash(`Đã tạo ${n.key}`);
                }}
                placeholder="+ Tạo issue (Enter)"
                className="w-full h-8 px-2 text-[12.5px] rounded-[3px] border border-transparent hover:border-slate-300 focus:border-[#4c9aff] outline-none"
              />
            </div>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="grid lg:grid-cols-[230px_minmax(0,1fr)] gap-3">
      <PlanPanel b={b} ver={verF} setVer={setVerF} epic={epicF} setEpic={setEpicF} canCreate={editable} />
      <div className="space-y-2.5 min-w-0">
        <FilterBar b={b} f={f} assignees={[...new Set(todo.map((i) => i.assignee).filter(Boolean))]} placeholder="Tìm trong backlog" />
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-[#0747a6] text-white rounded-[4px] px-3 py-1.5 text-[12.5px]" data-testid="ksel-bar">
            <b>Đã chọn {sel.length} issue</b>
            <button type="button" className="h-7 px-2 rounded-[3px] bg-white/15 hover:bg-white/25" onClick={() => (sel.forEach((id) => workActions.setKanbanSel(user, id, true)), flash(`Đã đưa ${sel.length} issue lên board`), setSel([]))} data-testid="ksel-up">
              Đưa lên board
            </button>
            <button type="button" className="h-7 px-2 rounded-[3px] bg-white/15 hover:bg-white/25" onClick={() => (sel.forEach((id) => workActions.setKanbanSel(user, id, false)), setSel([]))}>
              Trả về Backlog
            </button>
            <button type="button" className="ml-auto h-7 px-2 rounded-[3px] hover:bg-white/15" onClick={() => setSel([])}>
              Bỏ chọn
            </button>
          </div>
        )}
        {section(true)}
        {section(false)}
        <p className="text-[11.5px] text-slate-500">Kanban backlog tách việc chưa làm khỏi board: việc ở "Backlog" chưa hiện trên board; kéo (hoặc tick rồi bấm "Đưa lên board") để chọn việc đưa lên cột {firstCol}. Thứ tự trong danh sách là thứ tự ưu tiên.</p>
      </div>
    </div>
  );
};

// ==========================================================================
// Popup sprint
// ==========================================================================
const StartSprintModal: React.FC<{ sp: Sprint; b: WBoard; count: number; points: number; onClose: () => void }> = ({ sp, b, count, points, onClose }) => {
  const user = useWorkUser();
  const [name, setName] = useState(sp.name);
  const [goal, setGoal] = useState(sp.goal);
  const planned = sp.start && sp.end ? Math.round((daysBetween(sp.start, sp.end) + 3) / 7) : 2;
  const [startD, setStartD] = useState(sp.start || todayIso());
  const [weeks, setWeeks] = useState(sp.start ? 0 : 2);
  const [end, setEnd] = useState(sp.end || addDays(todayIso(), 13));
  const err = !name.trim() ? 'Nhập tên sprint' : end <= startD ? 'Ngày kết thúc phải sau ngày bắt đầu' : '';
  return (
    <WModal
      open
      onClose={onClose}
      title={`Bắt đầu sprint — ${count} issue${b.estimation !== 'none' ? `, ${points} ${BOARD_EST_UNIT[b.estimation]}` : ''}`}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            disabled={!!err}
            onClick={() => {
              workActions.startSprint(user, sp.id, { name: name.trim(), goal, start: startD, end });
              flash(`Đã bắt đầu ${name.trim()}`);
              onClose();
            }}
            data-testid="start-ok"
          >
            Bắt đầu
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <label className="block">
          <span className="text-[12px] text-slate-600">Tên sprint *</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={erp.inputFull} />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label>
            <span className="text-[12px] text-slate-600">Thời lượng</span>
            <select value={weeks} onChange={(e) => (setWeeks(Number(e.target.value)), Number(e.target.value) && setEnd(addDays(startD, Number(e.target.value) * 7 - 1)))} className={`${erp.inputFull} cursor-pointer`}>
              {[1, 2, 3, 4].map((w) => (
                <option key={w} value={w}>
                  {w} tuần
                </option>
              ))}
              <option value={0}>{sp.start ? `Theo lịch (~${planned} tuần)` : 'Tuỳ chọn'}</option>
            </select>
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Bắt đầu</span>
            <input type="date" value={startD} onChange={(e) => (setStartD(e.target.value), weeks && setEnd(addDays(e.target.value, weeks * 7 - 1)))} className={erp.inputFull} />
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Kết thúc</span>
            <input type="date" value={end} onChange={(e) => (setEnd(e.target.value), setWeeks(0))} className={erp.inputFull} />
          </label>
        </div>
        {err && <p className="text-[11.5px] text-rose-600">{err}</p>}
        <label className="block">
          <span className="text-[12px] text-slate-600">Mục tiêu sprint</span>
          <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
        </label>
        {b.estimation !== 'none' && <p className="text-[11.5px] text-slate-500">Số cam kết ({points}) được chốt khi bắt đầu, dùng cho biểu đồ velocity và burndown.</p>}
      </div>
    </WModal>
  );
};

const SprintModal: React.FC<{ sp: Sprint; onClose: () => void }> = ({ sp, onClose }) => {
  const user = useWorkUser();
  const [d, setD] = useState({ name: sp.name, goal: sp.goal, start: sp.start, end: sp.end });
  const err = !d.name.trim() ? 'Nhập tên sprint' : d.start && d.end && d.end <= d.start ? 'Ngày kết thúc phải sau ngày bắt đầu' : sp.state === 'active' && (!d.start || !d.end) ? 'Sprint đang chạy cần ngày bắt đầu, kết thúc' : '';
  return (
    <WModal
      open
      onClose={onClose}
      title={`Sửa sprint — ${sp.name}`}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" disabled={!!err} onClick={() => (workActions.editSprint(user, sp.id, { ...d, name: d.name.trim() }), flash('Đã lưu sprint'), onClose())} data-testid="sp-save">
            Lưu
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <label className="block">
          <span className="text-[12px] text-slate-600">Tên sprint *</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className={erp.inputFull} data-testid="sp-name" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="text-[12px] text-slate-600">Bắt đầu</span>
            <input type="date" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} className={erp.inputFull} />
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Kết thúc</span>
            <input type="date" value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} className={erp.inputFull} />
          </label>
        </div>
        <label className="block">
          <span className="text-[12px] text-slate-600">Mục tiêu sprint</span>
          <textarea value={d.goal} onChange={(e) => setD({ ...d, goal: e.target.value })} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
        </label>
        {err && <p className="text-[11.5px] text-rose-600">{err}</p>}
      </div>
    </WModal>
  );
};

/** Lên lịch nhiều sprint liên tiếp (vd 4 sprint × 1 tuần, Thứ 2 → Thứ 6). */
const PlanSprintsModal: React.FC<{ b: WBoard; pid: string; onClose: () => void }> = ({ b, pid, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const p = projectOf(s, pid)!;
  const last = boardSprints(s, b)
    .map((x) => x.end)
    .filter(Boolean)
    .sort()
    .pop();
  const nextMon = mondayOf(addDays(last && last >= todayIso() ? last : todayIso(), 3));
  const [x, setX] = useState({ count: 4, weeks: 1, start: nextMon, prefix: p.key });
  const preview = Array.from({ length: Math.min(x.count, 12) }, (_, k) => {
    const st = addDays(x.start, k * 7 * x.weeks);
    return `${x.prefix} - S${s.sprints.filter((z) => z.projectId === pid).length + k + 1} ${dmy(st).slice(0, 5)}–${dmy(addDays(st, 7 * x.weeks - 3)).slice(0, 5)}`;
  });
  return (
    <WModal
      open
      onClose={onClose}
      title="Lên lịch sprint"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" disabled={!x.prefix.trim() || x.count < 1} onClick={() => (workActions.planSprints(user, pid, { ...x, prefix: x.prefix.trim() }), flash(`Đã tạo ${x.count} sprint`), onClose())} data-testid="plan-ok">
            Tạo {x.count} sprint
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label>
            <span className="text-[12px] text-slate-600">Số sprint</span>
            <input type="number" min={1} max={12} value={x.count} onChange={(e) => setX({ ...x, count: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })} className={erp.inputFull} data-testid="plan-count" />
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Độ dài</span>
            <select value={x.weeks} onChange={(e) => setX({ ...x, weeks: Number(e.target.value) })} className={`${erp.inputFull} cursor-pointer`}>
              {[1, 2, 3, 4].map((w) => (
                <option key={w} value={w}>
                  {w} tuần
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Bắt đầu từ</span>
            <input type="date" value={x.start} onChange={(e) => setX({ ...x, start: e.target.value })} className={erp.inputFull} />
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Tiền tố tên</span>
            <input value={x.prefix} onChange={(e) => setX({ ...x, prefix: e.target.value })} className={erp.inputFull} />
          </label>
        </div>
        <div className="border border-slate-200 rounded-[4px] divide-y divide-slate-100 max-h-56 overflow-auto text-[12.5px]">
          {preview.map((n) => (
            <div key={n} className="px-2.5 py-1">
              {n}
            </div>
          ))}
        </div>
        <p className="text-[11.5px] text-slate-500">Mỗi sprint chạy từ ngày bắt đầu đến Thứ 6 của tuần cuối. Sprint tạo trước ở trạng thái "chưa bắt đầu" để kéo việc vào lập kế hoạch.</p>
      </div>
    </WModal>
  );
};

const CompleteSprintModal: React.FC<{ sp: Sprint; b: WBoard; onClose: () => void }> = ({ sp, b, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const inSp = s.issues.filter((i) => i.sprintId === sp.id && !i.archived && !i.parentId);
  const done = inSp.filter((i) => isDone(s, i));
  const open = inSp.filter((i) => !isDone(s, i));
  const futures = s.sprints.filter((x) => x.projectId === sp.projectId && x.state === 'future').sort((a, c) => (a.start || '9999').localeCompare(c.start || '9999'));
  const [to, setTo] = useState(futures[0]?.id || '');
  const pts = (xs: Issue[]) => xs.reduce((t, i) => t + boardEstimate(s, b, i), 0);
  const unit = BOARD_EST_UNIT[b.estimation];
  return (
    <WModal
      open
      onClose={onClose}
      title={`Hoàn thành ${sp.name}`}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            onClick={() => {
              workActions.completeSprint(user, sp.id, to);
              flash(`Đã hoàn thành ${sp.name}: xong ${done.length} issue, chuyển ${open.length} issue sang ${futures.find((x) => x.id === to)?.name || 'Backlog'}`);
              onClose();
            }}
            data-testid="complete-ok"
          >
            Hoàn thành sprint
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="border border-emerald-200 bg-emerald-50 rounded-[4px] p-2.5">
            <div className="text-[22px] font-bold text-emerald-700">{done.length}</div>
            <div className="text-[12px] text-emerald-800">issue đã xong{unit ? ` · ${pts(done)} ${unit}` : ''}</div>
          </div>
          <div className="border border-amber-200 bg-amber-50 rounded-[4px] p-2.5">
            <div className="text-[22px] font-bold text-amber-700">{open.length}</div>
            <div className="text-[12px] text-amber-800">issue chưa xong{unit ? ` · ${pts(open)} ${unit}` : ''}</div>
          </div>
        </div>
        {open.length > 0 && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Chuyển {open.length} issue chưa xong sang</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} className={`${erp.inputFull} cursor-pointer`} data-testid="complete-to">
              {futures.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              <option value="">Backlog</option>
            </select>
          </label>
        )}
        <div className="max-h-48 overflow-auto border border-slate-200 rounded-[4px] divide-y divide-slate-100">
          {open.map((i) => (
            <div key={i.id} className="flex items-center gap-2 px-2 py-1 text-[12.5px]">
              <TypeIcon type={i.type} size={14} />
              <IssueKey issue={i} />
              <span className="truncate flex-1">{i.summary}</span>
              <StatusLozenge issue={i} />
            </div>
          ))}
        </div>
      </div>
    </WModal>
  );
};

/** Có màn Backlog cho board không (Scrum luôn có; Kanban khi bật Kanban backlog). */
export const hasBacklog = (b: WBoard) => b.type === 'scrum' || b.kanbanBacklog;
export const BacklogFor: React.FC<{ b: WBoard }> = ({ b }) => (b.type === 'scrum' ? <BacklogView b={b} /> : <KanbanBacklogView b={b} />);
