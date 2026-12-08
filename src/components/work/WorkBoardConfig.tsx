/**
 * iMIS Work — Màn Board / Backlog trên menu (chọn board) và Cấu hình board (như "Configure board" của Jira):
 *  Chung (tên, project, quản trị board, phạm vi), Cột (trạng thái, Min / Max, ràng buộc, Kanban backlog),
 *  Swimlane, Quick filter (kèm câu JQL tương đương), Thẻ (màu thẻ, ước lượng, số ngày trong cột).
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Columns3, Filter, LayoutGrid, ListOrdered, Plus, RotateCcw, Rows3, Save, Settings2, SquareKanban, Trash2 } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, Panel, Segmented, erp } from '../erp/Erp';
import {
  BoardColumn, BoardType, CARD_COLOR_LABEL, CONSTRAINT_LABEL, CardColorBy, ConstraintBy, DEFAULT_COLUMNS, FUNC_LABEL, FuncRole, ISSUE_TYPES, KANBAN_COLUMNS, PRIORITIES, PRIORITY_LABEL, Priority, QF_KIND_LABEL, QF_NEEDS_VALUES, QfKind, QuickFilter, SWIMLANE_LABEL, SwimlaneBy, WBoard,
  boardActiveSprint, boardIssues, boardOf, boardsFor, canAdmin, canAdminBoard, catOf, defaultQuickFilters, newBoard, projectOf, qfJql, useWork, useWorkUser, workActions, workflowOf,
} from '../../work/workStore';
import { CAT_CLS, WModal, WorkToolbar, flash } from './workUi';
import { BacklogFor, BoardView, hasBacklog, setCurBoard, useCurBoard } from './WorkBoard';

// ==========================================================================
// Chọn board
// ==========================================================================
export const BoardPicker: React.FC<{ value: string; onChange: (id: string) => void; boards: WBoard[]; testid?: string }> = ({ value, onChange, boards, testid = 'board-pick' }) => {
  const s = useWork();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${erp.input} h-8 max-w-[340px] cursor-pointer font-semibold`} data-testid={testid}>
      {(['scrum', 'kanban'] as BoardType[]).map((t) => {
        const xs = boards.filter((b) => b.type === t);
        return xs.length ? (
          <optgroup key={t} label={t === 'scrum' ? 'Board Scrum' : 'Board Kanban'}>
            {xs.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {b.projects.map((pid) => projectOf(s, pid)?.key).join(', ')}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </select>
  );
};

// ==========================================================================
// Màn Board / Backlog trên menu iMIS Work
// ==========================================================================
export const WorkBoardPage: React.FC<{ mode: 'board' | 'backlog'; onNavigate?: (p: string) => void }> = ({ mode, onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const cur = useCurBoard();
  const [config, setConfig] = useState(false);
  const [creating, setCreating] = useState(false);
  // board có nhiều việc đang mở lên đầu danh sách chọn
  const openCount = (b: WBoard) => s.issues.filter((i) => b.projects.includes(i.projectId) && !i.archived && catOf(s, i) !== 'done').length;
  const mine = boardsFor(s, user).sort((a, c) => openCount(c) - openCount(a));
  const list = mode === 'backlog' ? mine.filter(hasBacklog) : mine;
  const b = list.find((x) => x.id === cur) || list[0];
  const admin = b ? canAdminBoard(s, b, user) : false;
  const go = (m: 'board' | 'backlog') => onNavigate?.(m === 'board' ? 'Work · Board' : 'Work · Backlog');
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar
        crumbs={['iMIS Work · Quản lý công việc', mode === 'board' ? 'Board' : 'Backlog']}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {mode === 'board' ? <SquareKanban size={18} /> : <ListOrdered size={18} />}
            {mode === 'board' ? 'Board' : 'Backlog'}
            {b && <BoardPicker value={b.id} onChange={setCurBoard} boards={list} />}
          </span>
        }
        actions={
          <>
            {b && mode === 'board' && hasBacklog(b) && (
              <Btn icon={ListOrdered} onClick={() => go('backlog')} data-testid="to-backlog">
                {b.type === 'scrum' ? 'Backlog' : 'Kanban backlog'}
              </Btn>
            )}
            {b && mode === 'backlog' && (
              <Btn icon={SquareKanban} onClick={() => go('board')} data-testid="to-board">
                {b.type === 'scrum' ? 'Board sprint' : 'Board Kanban'}
              </Btn>
            )}
            {b && (
              <Btn icon={Settings2} variant={config ? 'primary' : 'default'} onClick={() => setConfig(!config)} data-testid="board-config">
                Cấu hình board
              </Btn>
            )}
            <Btn icon={Plus} onClick={() => setCreating(true)} data-testid="board-new">
              Tạo board
            </Btn>
          </>
        }
        meta={
          b
            ? [
                { label: 'Loại', value: b.type === 'scrum' ? 'Scrum' : 'Kanban' },
                { label: 'Project', value: b.projects.map((pid) => projectOf(s, pid)?.key).join(', ') },
                { label: b.type === 'scrum' ? 'Sprint đang chạy' : 'Issue trên board', value: b.type === 'scrum' ? boardActiveSprint(s, b)?.name || '—' : boardIssues(s, b).length },
                { label: 'Quản trị board', value: b.admins.join(', ') || '—' },
                { label: 'Quyền của bạn', value: admin ? 'Quản trị board' : 'Xem / làm việc' },
              ]
            : []
        }
      />
      {!b && (
        <div className="bg-white border border-slate-300 rounded-[4px] p-8 text-center text-slate-500">
          {mode === 'backlog' && mine.length ? 'Các board bạn tham gia đều là Kanban chưa bật Kanban backlog. Bật ở Cấu hình board › Cột.' : 'Bạn chưa tham gia project nào có board.'}
        </div>
      )}
      {b && config && <BoardConfig key={b.id} b={b} onClose={() => setConfig(false)} />}
      {b && !config && (mode === 'board' ? <BoardView b={b} onBacklog={hasBacklog(b) ? () => go('backlog') : undefined} /> : <BacklogFor b={b} />)}
      {creating && <CreateBoardModal onClose={() => setCreating(false)} onCreated={(id) => (setCurBoard(id), setCreating(false))} />}
    </ErpPage>
  );
};

// ==========================================================================
// Tạo board
// ==========================================================================
export const CreateBoardModal: React.FC<{ onClose: () => void; onCreated: (id: string) => void; projectId?: string }> = ({ onClose, onCreated, projectId }) => {
  const s = useWork();
  const user = useWorkUser();
  const projects = s.projects.filter((p) => !p.archived && canAdmin(p, user));
  const [type, setType] = useState<BoardType>('kanban');
  const [pid, setPid] = useState(projectId || projects[0]?.id || '');
  const p = projectOf(s, pid);
  const [name, setName] = useState('');
  const err = !p ? 'Chọn project (bạn cần là Project Admin)' : !name.trim() ? 'Nhập tên board' : '';
  return (
    <WModal
      open
      onClose={onClose}
      title="Tạo board"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            disabled={!!err}
            onClick={() => {
              const b = { ...newBoard(p!, type, user, name.trim()), admins: [...new Set([user, p!.lead])] };
              workActions.saveBoard(user, b, true);
              flash(`Đã tạo board ${b.name}`);
              onCreated(b.id);
            }}
            data-testid="nb-ok"
          >
            Tạo board
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(['scrum', 'kanban'] as BoardType[]).map((t) => (
            <button key={t} type="button" onClick={() => setType(t)} className={`text-left border rounded-[4px] p-2.5 ${type === t ? 'border-[#1f5fa8] bg-[#eaf2fc] ring-1 ring-[#1f5fa8]' : 'border-slate-300 hover:bg-slate-50'}`} data-testid={`nb-${t}`}>
              <b className="text-[13px]">{t === 'scrum' ? 'Scrum' : 'Kanban'}</b>
              <p className="text-[11.5px] text-slate-500 mt-0.5">{t === 'scrum' ? 'Làm theo sprint: backlog, lập kế hoạch sprint, burndown, velocity.' : 'Luồng liên tục: giới hạn WIP, Kanban backlog, ẩn việc đã xong.'}</p>
            </button>
          ))}
        </div>
        <label className="block">
          <span className="text-[12px] text-slate-600">Project *</span>
          <select value={pid} onChange={(e) => setPid(e.target.value)} className={`${erp.inputFull} cursor-pointer`} data-testid="nb-project">
            {projects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.key} — {x.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] text-slate-600">Tên board *</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={p ? `${p.key} — ${type === 'scrum' ? 'Sprint 1 tuần' : 'Hỗ trợ'}` : ''} className={erp.inputFull} data-testid="nb-name" />
        </label>
        <p className="text-[11.5px] text-slate-500">Board mới dùng cấu hình mẫu theo board công ty: {type === 'scrum' ? 'cột theo workflow, swimlane theo Story, Story Points, quick filter theo nhóm DEV / QC / BA' : 'To Do / In Progress (Max 5) / Resolved / Testing / Closed, swimlane Expedite, màu thẻ theo người nhận, ẩn việc xong quá 14 ngày'}. Sửa lại trong Cấu hình board.</p>
        {err && <p className="text-[11.5px] text-rose-600">{err}</p>}
      </div>
    </WModal>
  );
};

// ==========================================================================
// Cấu hình board
// ==========================================================================
type CTab = 'general' | 'columns' | 'swim' | 'qf' | 'card';
export const BoardConfig: React.FC<{ b: WBoard; onClose?: () => void }> = ({ b, onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const admin = canAdminBoard(s, b, user);
  const [tab, setTab] = useState<CTab>('columns');
  const [d, setD] = useState<WBoard>(b);
  const dirty = JSON.stringify(d) !== JSON.stringify(b);
  const p0 = projectOf(s, d.projects[0]);
  const statuses = p0 ? [...new Map([workflowOf(s, p0, 'Bug'), workflowOf(s, p0, 'Task')].flatMap((w) => w.statuses).map((x) => [x.id, x])).values()] : [];
  const placed = new Set(d.columns.flatMap((c) => c.statuses));
  const setCol = (id: string, patch: Partial<BoardColumn>) => setD({ ...d, columns: d.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const moveCol = (k: number, dir: -1 | 1) => {
    const xs = [...d.columns];
    [xs[k], xs[k + dir]] = [xs[k + dir], xs[k]];
    setD({ ...d, columns: xs });
  };
  const setQf = (id: string, patch: Partial<QuickFilter>) => setD({ ...d, quickFilters: d.quickFilters.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const moveQf = (k: number, dir: -1 | 1) => {
    const xs = [...d.quickFilters];
    [xs[k], xs[k + dir]] = [xs[k + dir], xs[k]];
    setD({ ...d, quickFilters: xs });
  };
  const save = () => {
    if (!d.name.trim()) return flash('Nhập tên board', 'error');
    if (!d.projects.length) return flash('Board cần ít nhất 1 project', 'error');
    if (!d.columns.length || d.columns.some((c) => !c.name.trim())) return flash('Mỗi cột cần có tên', 'error');
    if (d.columns.some((c) => c.min && c.max && c.min > c.max)) return flash('Min của cột không được lớn hơn Max', 'error');
    if (d.quickFilters.some((q) => !q.name.trim() || (QF_NEEDS_VALUES.includes(q.kind) && !q.values.length))) return flash('Mỗi quick filter cần tên và giá trị lọc', 'error');
    workActions.saveBoard(user, { ...d, name: d.name.trim() }, false);
    flash('Đã lưu cấu hình board');
  };
  const othersOfProject = s.boards.filter((x) => x.id !== b.id && x.projects.some((pid) => b.projects.includes(pid)));
  // ---- giá trị chọn cho quick filter ----
  const members = [...new Set<string>(d.projects.flatMap((pid) => projectOf(s, pid)?.members.map((m) => m.name) || []))];
  const valueOptions = (k: QfKind): { v: string; l: string }[] => {
    switch (k) {
      case 'people':
        return members.map((m) => ({ v: m, l: m }));
      case 'func':
        return (Object.keys(FUNC_LABEL) as FuncRole[]).map((f) => ({ v: f, l: FUNC_LABEL[f] }));
      case 'types':
        return ISSUE_TYPES.map((t) => ({ v: t, l: t }));
      case 'statuses':
        return statuses.map((x) => ({ v: x.id, l: x.name }));
      case 'labels':
        return s.labels.map((l) => ({ v: l, l }));
      case 'priorities':
        return PRIORITIES.map((x) => ({ v: x, l: PRIORITY_LABEL[x] }));
      case 'epics':
        return s.issues.filter((i) => d.projects.includes(i.projectId) && i.type === 'Epic' && !i.archived).map((e) => ({ v: e.id, l: `${e.key} ${e.summary}` }));
      case 'versions':
        return d.projects.flatMap((pid) => projectOf(s, pid)?.versions.map((v) => ({ v: v.name, l: `${v.name}${v.released ? ' (đã phát hành)' : ''}` })) || []);
      default:
        return [];
    }
  };
  const ro = !admin;
  return (
    <div className="space-y-3" data-testid="board-config-panel">
      {ro && <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-[4px] px-3 py-1.5 text-[12px]">Chỉ quản trị board (hoặc Project Admin) được sửa cấu hình. Bạn đang xem ở chế độ chỉ đọc.</div>}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<CTab>
          options={[
            { key: 'general', label: 'Chung' },
            { key: 'columns', label: `Cột (${d.columns.length})` },
            { key: 'swim', label: 'Swimlane' },
            { key: 'qf', label: `Quick filter (${d.quickFilters.length})` },
            { key: 'card', label: 'Thẻ & ước lượng' },
          ]}
          value={tab}
          onChange={setTab}
        />
        <span className="ml-auto flex gap-1.5">
          {admin && dirty && (
            <Btn icon={RotateCcw} onClick={() => setD(b)}>
              Huỷ thay đổi
            </Btn>
          )}
          {admin && (
            <Btn variant="primary" icon={Save} disabled={!dirty} onClick={save} data-testid="bc-save">
              Lưu cấu hình
            </Btn>
          )}
          {onClose && <Btn onClick={onClose}>Đóng</Btn>}
        </span>
      </div>

      {tab === 'general' && (
        <div className="grid xl:grid-cols-2 gap-3">
          <Panel title="Thông tin board" icon={LayoutGrid}>
            <div className="space-y-2.5">
              <label className="block">
                <span className="text-[12px] text-slate-600">Tên board *</span>
                <input value={d.name} disabled={ro} onChange={(e) => setD({ ...d, name: e.target.value })} className={erp.inputFull} data-testid="bc-name" />
              </label>
              <div className="text-[12.5px]">
                <span className="text-slate-600">Loại board: </span>
                <b>{d.type === 'scrum' ? 'Scrum' : 'Kanban'}</b> <span className="text-slate-400">(không đổi được — tạo board mới nếu cần loại khác)</span>
              </div>
              <div>
                <span className="text-[12px] text-slate-600">Quản trị board</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {members.map((m) => {
                    const on = d.admins.includes(m);
                    return (
                      <button key={m} type="button" disabled={ro} onClick={() => setD({ ...d, admins: on ? d.admins.filter((x) => x !== m) : [...d.admins, m] })} className={`h-6 px-2 rounded-full border text-[11.5px] ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`}>
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Panel>
          <Panel title="Phạm vi issue (Filter)" icon={Filter} footer={`JQL tương đương: project in (${d.projects.map((pid) => projectOf(s, pid)?.key).join(', ')}) ORDER BY Rank ASC${d.type === 'kanban' && d.unreleasedOnly ? ' · Sub-filter: fixVersion in unreleasedVersions() OR fixVersion is EMPTY' : ''}`}>
            <div className="space-y-2.5">
              <div>
                <span className="text-[12px] text-slate-600">Project trên board</span>
                <div className="flex flex-wrap gap-1 mt-1 max-h-36 overflow-auto">
                  {s.projects
                    .filter((p) => !p.archived && (d.projects.includes(p.id) || canAdmin(p, user)))
                    .map((p) => {
                      const on = d.projects.includes(p.id);
                      return (
                        <button key={p.id} type="button" disabled={ro} onClick={() => setD({ ...d, projects: on ? d.projects.filter((x) => x !== p.id) : [...d.projects, p.id] })} className={`h-6 px-2 rounded-[3px] border text-[11.5px] font-mono ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`} title={p.title}>
                          {p.key}
                        </button>
                      );
                    })}
                </div>
              </div>
              {d.type === 'kanban' && (
                <>
                  <label className="flex items-center gap-2 text-[12.5px]">
                    <input type="checkbox" checked={d.unreleasedOnly} disabled={ro} onChange={(e) => setD({ ...d, unreleasedOnly: e.target.checked })} />
                    Chỉ hiện issue của version chưa phát hành hoặc chưa gán version
                  </label>
                  <label className="flex items-center gap-2 text-[12.5px]">
                    Ẩn việc đã xong quá
                    <select value={d.doneCutoff} disabled={ro} onChange={(e) => setD({ ...d, doneCutoff: Number(e.target.value) })} className={`${erp.input} h-7 cursor-pointer`} data-testid="bc-cutoff">
                      {[
                        [0, 'Không ẩn'],
                        [7, '1 tuần'],
                        [14, '2 tuần'],
                        [28, '4 tuần'],
                      ].map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          </Panel>
          {admin && othersOfProject.length + 1 > 1 && (
            <Panel title="Xoá board" icon={Trash2}>
              <p className="text-[12.5px] text-slate-600 mb-2">Xoá board không xoá issue, sprint hay project. Project vẫn còn {othersOfProject.length} board khác.</p>
              <Btn
                variant="danger"
                icon={Trash2}
                onClick={() => {
                  workActions.deleteBoard(user, b.id);
                  setCurBoard(othersOfProject[0]?.id || '');
                  flash(`Đã xoá board ${b.name}`);
                  onClose?.();
                }}
                data-testid="bc-delete"
              >
                Xoá board này
              </Btn>
            </Panel>
          )}
        </div>
      )}

      {tab === 'columns' && (
        <Panel
          title="Cột board — gán trạng thái, giới hạn Min / Max"
          icon={Columns3}
          noPad
          actions={
            admin && (
              <>
                <Btn icon={RotateCcw} className="h-7" onClick={() => setD({ ...d, columns: (d.type === 'kanban' ? KANBAN_COLUMNS : DEFAULT_COLUMNS).map((c) => ({ ...c })) })}>
                  Cột mẫu
                </Btn>
                <Btn icon={Plus} className="h-7" onClick={() => setD({ ...d, columns: [...d.columns, { id: `c-${Date.now()}`, name: 'Cột mới', statuses: [] }] })} data-testid="bc-addcol">
                  Thêm cột
                </Btn>
              </>
            )
          }
          footer={`Trạng thái chưa gán cột sẽ không hiện trên board${statuses.some((x) => !placed.has(x.id)) ? `: ${statuses.filter((x) => !placed.has(x.id)).map((x) => x.name).join(', ')}` : ''}. Kéo thẻ vào cột nhiều trạng thái ⇒ hệ thống chọn bước chuyển hợp lệ đầu tiên.`}
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2 border-b border-slate-200 text-[12.5px]">
            <label className="flex items-center gap-2">
              Ràng buộc cột
              <select value={d.constraint} disabled={ro} onChange={(e) => setD({ ...d, constraint: e.target.value as ConstraintBy })} className={`${erp.input} h-7 cursor-pointer`} data-testid="bc-constraint">
                {(Object.keys(CONSTRAINT_LABEL) as ConstraintBy[]).map((k) => (
                  <option key={k} value={k}>
                    {CONSTRAINT_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            {d.type === 'kanban' && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={d.kanbanBacklog} disabled={ro} onChange={(e) => setD({ ...d, kanbanBacklog: e.target.checked })} data-testid="bc-kbacklog" />
                Bật Kanban backlog (việc chưa làm nằm ở Backlog, chọn mới lên cột {d.columns[0]?.name || 'đầu'})
              </label>
            )}
          </div>
          <table className={erp.table} data-testid="cols-table">
            <thead>
              <tr>
                {['#', 'Tên cột', 'Trạng thái trong cột', 'Min', 'Max', ''].map((h, k) => (
                  <th key={k} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.columns.map((c, k) => (
                <tr key={c.id} className={erp.tr}>
                  <td className={`${erp.td} text-center text-slate-500 whitespace-nowrap`}>
                    {k + 1}
                    {admin && (
                      <span className="inline-flex flex-col ml-1 align-middle">
                        <button type="button" disabled={k === 0} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" onClick={() => moveCol(k, -1)}>
                          <ArrowUp size={10} />
                        </button>
                        <button type="button" disabled={k === d.columns.length - 1} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" onClick={() => moveCol(k, 1)}>
                          <ArrowDown size={10} />
                        </button>
                      </span>
                    )}
                  </td>
                  <td className={erp.td}>
                    <input value={c.name} disabled={ro} onChange={(e) => setCol(c.id, { name: e.target.value })} className={`${erp.inputFull} h-7 min-w-[120px]`} data-testid={`bc-colname-${k}`} />
                  </td>
                  <td className={erp.td}>
                    <div className="flex flex-wrap gap-1">
                      {statuses.map((x) => {
                        const on = c.statuses.includes(x.id);
                        const elsewhere = !on && placed.has(x.id);
                        return (
                          <button
                            key={x.id}
                            type="button"
                            disabled={ro || elsewhere}
                            onClick={() => setCol(c.id, { statuses: on ? c.statuses.filter((z) => z !== x.id) : [...c.statuses, x.id] })}
                            className={`h-6 px-1.5 rounded-[3px] border text-[10.5px] font-bold uppercase ${on ? CAT_CLS[x.cat] : elsewhere ? 'border-slate-200 text-slate-300' : 'border-dashed border-slate-300 text-slate-500 hover:bg-slate-50'}`}
                            title={elsewhere ? 'Đã thuộc cột khác' : on ? 'Bỏ khỏi cột' : 'Thêm vào cột'}
                            data-testid={`bc-st-${k}-${x.id}`}
                          >
                            {x.name}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  {(['min', 'max'] as const).map((m) => (
                    <td key={m} className={erp.td}>
                      <input type="number" min={0} value={c[m] || ''} disabled={ro || d.constraint === 'none'} onChange={(e) => setCol(c.id, { [m]: Number(e.target.value) || undefined })} className={`${erp.input} h-7 w-14 text-right`} data-testid={`bc-${m}-${k}`} />
                    </td>
                  ))}
                  <td className={`${erp.td} text-center`}>
                    {admin && (
                      <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, columns: d.columns.filter((x) => x.id !== c.id) })}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {tab === 'swim' && (
        <Panel title="Swimlane" icon={Rows3} footer="Board công ty: Scrum dùng swimlane theo Story (sub-task nằm dưới story cha); Kanban dùng swimlane tuỳ chỉnh theo ưu tiên (Expedite = Highest).">
          <div className="space-y-3">
            <div className="space-y-1">
              {(Object.keys(SWIMLANE_LABEL) as SwimlaneBy[]).map((k) => (
                <label key={k} className="flex items-center gap-2 text-[12.5px]">
                  <input type="radio" name="swim" checked={d.swimlane === k} disabled={ro} onChange={() => setD({ ...d, swimlane: k })} data-testid={`bc-swim-${k}`} />
                  {SWIMLANE_LABEL[k]}
                </label>
              ))}
            </div>
            {d.swimlane === 'priority' && (
              <table className={erp.table}>
                <thead>
                  <tr>
                    {['Tên swimlane', 'Ưu tiên', ''].map((h, k) => (
                      <th key={k} className={erp.th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.lanes.map((l, k) => (
                    <tr key={k} className={erp.tr}>
                      <td className={erp.td}>
                        <input value={l.name} disabled={ro} onChange={(e) => setD({ ...d, lanes: d.lanes.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} className={`${erp.inputFull} h-7`} />
                      </td>
                      <td className={erp.td}>
                        <div className="flex gap-1">
                          {PRIORITIES.map((pr: Priority) => {
                            const on = l.priorities.includes(pr);
                            return (
                              <button key={pr} type="button" disabled={ro} onClick={() => setD({ ...d, lanes: d.lanes.map((x, j) => (j === k ? { ...x, priorities: on ? x.priorities.filter((z) => z !== pr) : [...x.priorities, pr] } : x)) })} className={`h-6 px-2 rounded-[3px] border text-[11px] ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'border-slate-300 text-slate-500'}`}>
                                {PRIORITY_LABEL[pr]}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className={`${erp.td} text-center`}>
                        {admin && (
                          <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, lanes: d.lanes.filter((_, j) => j !== k) })}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3} className={`${erp.td} text-slate-500`}>
                      Còn lại — mọi issue không thuộc swimlane trên
                      {admin && (
                        <button type="button" className="ml-3 text-[#1f5fa8] hover:underline" onClick={() => setD({ ...d, lanes: [...d.lanes, { name: 'Swimlane mới', priorities: [] }] })}>
                          + Thêm swimlane
                        </button>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      )}

      {tab === 'qf' && (
        <Panel
          title="Quick filter"
          icon={Filter}
          noPad
          actions={
            admin && (
              <>
                <Btn icon={RotateCcw} className="h-7" onClick={() => setD({ ...d, quickFilters: defaultQuickFilters(d.type) })}>
                  Bộ lọc mẫu
                </Btn>
                <Btn icon={Plus} className="h-7" onClick={() => setD({ ...d, quickFilters: [...d.quickFilters, { id: `qf-${Date.now()}`, name: '', kind: 'people', values: [] }] })} data-testid="bc-addqf">
                  Thêm quick filter
                </Btn>
              </>
            )
          }
          footer="Bật nhiều quick filter cùng lúc trên board / backlog ⇒ issue phải thoả tất cả (AND), như Jira. Cột JQL để đối chiếu với bộ lọc đang dùng trên Jira."
        >
          <table className={erp.table} data-testid="qf-table">
            <thead>
              <tr>
                {['#', 'Tên', 'Điều kiện', 'Giá trị', 'JQL tương đương', ''].map((h, k) => (
                  <th key={k} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.quickFilters.map((q, k) => {
                const opts = valueOptions(q.kind);
                return (
                  <tr key={q.id} className={erp.tr}>
                    <td className={`${erp.td} text-center text-slate-500 whitespace-nowrap`}>
                      {k + 1}
                      {admin && (
                        <span className="inline-flex flex-col ml-1 align-middle">
                          <button type="button" disabled={k === 0} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" onClick={() => moveQf(k, -1)}>
                            <ArrowUp size={10} />
                          </button>
                          <button type="button" disabled={k === d.quickFilters.length - 1} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" onClick={() => moveQf(k, 1)}>
                            <ArrowDown size={10} />
                          </button>
                        </span>
                      )}
                    </td>
                    <td className={erp.td}>
                      <input value={q.name} disabled={ro} onChange={(e) => setQf(q.id, { name: e.target.value })} placeholder="Tên hiện trên board" className={`${erp.inputFull} h-7 min-w-[140px]`} data-testid={`qf-name-${k}`} />
                    </td>
                    <td className={erp.td}>
                      <select value={q.kind} disabled={ro} onChange={(e) => setQf(q.id, { kind: e.target.value as QfKind, values: [] })} className={`${erp.input} h-7 cursor-pointer`} data-testid={`qf-kind-${k}`}>
                        {(Object.keys(QF_KIND_LABEL) as QfKind[]).map((x) => (
                          <option key={x} value={x}>
                            {QF_KIND_LABEL[x]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={erp.td}>
                      {QF_NEEDS_VALUES.includes(q.kind) ? (
                        <div className="flex flex-wrap gap-1 max-w-[420px]">
                          {opts.map((o) => {
                            const on = q.values.includes(o.v);
                            return (
                              <button key={o.v} type="button" disabled={ro} onClick={() => setQf(q.id, { values: on ? q.values.filter((x) => x !== o.v) : [...q.values, o.v] })} className={`h-6 px-1.5 rounded-[3px] border text-[11px] ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`} data-testid={`qf-val-${k}-${o.v}`}>
                                {o.l}
                              </button>
                            );
                          })}
                          {!opts.length && <span className="text-slate-400 text-[11.5px]">Chưa có giá trị</span>}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11.5px]">—</span>
                      )}
                    </td>
                    <td className={`${erp.td} font-mono text-[11px] text-slate-600`}>{qfJql(s, q)}</td>
                    <td className={`${erp.td} text-center`}>
                      {admin && (
                        <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, quickFilters: d.quickFilters.filter((x) => x.id !== q.id) })}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      {tab === 'card' && (
        <div className="grid xl:grid-cols-2 gap-3">
          <Panel title="Thẻ trên board" icon={SquareKanban}>
            <div className="space-y-2.5 text-[12.5px]">
              <label className="flex items-center gap-2">
                Màu thẻ
                <select value={d.cardColor} disabled={ro} onChange={(e) => setD({ ...d, cardColor: e.target.value as CardColorBy })} className={`${erp.input} h-7 cursor-pointer`} data-testid="bc-color">
                  {(Object.keys(CARD_COLOR_LABEL) as CardColorBy[]).map((k) => (
                    <option key={k} value={k}>
                      {CARD_COLOR_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={d.daysInColumn} disabled={ro} onChange={(e) => setD({ ...d, daysInColumn: e.target.checked })} data-testid="bc-days" />
                Hiện số ngày issue nằm ở trạng thái hiện tại (Days in column)
              </label>
              <p className="text-[11.5px] text-slate-500">Thẻ luôn hiện: loại issue, mã, tiêu đề, Epic, Fix Version, nhãn, hạn, sub-task xong / tổng, ước lượng, ưu tiên, người nhận và cờ (Flagged).</p>
            </div>
          </Panel>
          <Panel title="Ước lượng" icon={ListOrdered}>
            <div className="space-y-1 text-[12.5px]">
              {(
                [
                  ['points', 'Story Points (dùng cho velocity, burndown)'],
                  ['hours', 'Original Estimate (giờ)'],
                  ['none', 'Không ước lượng (đếm số issue)'],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="radio" name="est" checked={d.estimation === k} disabled={ro} onChange={() => setD({ ...d, estimation: k })} />
                  {l}
                </label>
              ))}
            </div>
          </Panel>
        </div>
      )}
      <p className="text-[11.5px] text-slate-500">
        Board {d.name} đang có {boardIssues(s, b, 'all').filter((i) => catOf(s, i) !== 'done').length} issue chưa xong. Cấu hình chỉ ảnh hưởng cách hiển thị trên board, không đổi workflow hay dữ liệu issue.
      </p>
    </div>
  );
};

/** Board của 1 project (tab trong project): chọn board khi project có nhiều board. */
export const useProjectBoard = (pid: string) => {
  const s = useWork();
  const cur = useCurBoard();
  const list = s.boards.filter((b) => b.projects.includes(pid));
  const b = list.find((x) => x.id === cur) || list[0];
  return { list, b: b ? boardOf(s, b.id) : undefined };
};
