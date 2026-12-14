/**
 * iMIS Work — Dự án & Board.
 *  - Danh sách project nhóm theo dự án iMIS: mỗi mã có hiệu lực (KD / SX / outsource / bảo hành) ⇒ 1 project tự sinh,
 *    tên và key theo quy chuẩn VTX-SX-HD-11 mục 4.2: [Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH] — key = các mã viết liền.
 *  - Đăng ký tạo project (mục 4.1): Tên dự án, Mã dự án, Project Lead, Danh sách nhân sự (+ chức danh).
 *  - Mở project: Backlog · Board · Gantt · Danh sách issue · Báo cáo (sprint + chất lượng Bug) · Cài đặt (thành viên + chức danh,
 *    component / version, cột board, workflow EDS, nhật ký).
 */
import React, { useMemo, useState } from 'react';
import { Archive, BarChart3, Bug, ChevronDown, ChevronRight, Columns3, Cog, FolderKanban, GanttChart, History, LayoutList, ListOrdered, Plus, RotateCcw, Save, Trash2, Users } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, KpiBox, Panel, Segmented, Tag, erp } from '../erp/Erp';
import { useBusinessProjects } from '../../business/BusinessProjectContext';
import {
  ACTORS, ACTOR_LABEL, Actor, CAT_LABEL, CAUSES, CODE_KIND_LABEL, Column, DEFAULT_COLUMNS, DEFAULT_TYPE_WF, DEFECT_LABEL, DEFECT_TYPES, DefectType, EMPTY_CRITERIA, FUNC_LABEL, FUNC_ROLES, FuncRole, ProjRole, REQ_LABEL, ROLE_LABEL, ReqField, SEVERITIES, SEVERITY_LABEL, ST, StatusCat, Transition, WORK_PEOPLE, WProject, Workflow,
  activeSprint, addDays, canAdmin, catOf, daysBetween, dmy, dt, estimateOf, isBugType, isDone, keyFrom, loggedOf, mondayOf, nowIso, projectKeyOf, projectLabel, roleIn, setCurProject, todayIso, useCurProject, useWork, useWorkUser, workActions, workflowOf,
} from '../../work/workStore';
import { Avatar, CAT_CLS, WModal, WorkToolbar, flash } from './workUi';
import { BacklogFor, BoardView, hasBacklog, setCurBoard } from './WorkBoard';
import { BoardConfig, BoardPicker, CreateBoardModal, useProjectBoard } from './WorkBoardConfig';
import { GroupedBars, HBars, LineChart, CHART } from './WorkCharts';
import { IssueTable } from './WorkPages';
import { GanttView } from './WorkGantt';

import { PagedRows } from '../erp/Paging';
// ==========================================================================
// Danh sách project
// ==========================================================================
export const WorkProjectsPage: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const cur = useCurProject();
  const p = s.projects.find((x) => x.id === cur);
  if (p) return <ProjectWorkspace p={p} onNavigate={onNavigate} />;
  return <ProjectList onNavigate={onNavigate} user={user} />;
};

const ProjectList: React.FC<{ onNavigate?: (p: string) => void; user: string }> = ({ onNavigate, user }) => {
  const s = useWork();
  const [showArch, setShowArch] = useState(false);
  const [mineOnly, setMineOnly] = useState(true);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const list = s.projects.filter((p) => (showArch ? true : !p.archived) && (!mineOnly || roleIn(p, user)) && (!q.trim() || `${p.key} ${p.name} ${p.title} ${p.bizCode || ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const groups = [...new Set<string>(list.map((p) => p.bizCode || ''))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  const auto = s.projects.filter((p) => p.auto).length;
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar
        crumbs={['iMIS Work · Quản lý công việc', 'Dự án & Board']}
        title="Dự án & Board"
        actions={
          <Btn variant="primary" icon={Plus} onClick={() => setCreating(true)} data-testid="proj-create">
            Đăng ký tạo project
          </Btn>
        }
      />
      <div className="flex items-start gap-2 bg-sky-50 border border-sky-200 text-sky-900 rounded-[4px] px-3 py-2 text-[12px]" data-testid="proj-auto-info">
        <FolderKanban size={14} className="mt-0.5 shrink-0" />
        <span>
          <b>{auto}</b> project tự sinh theo <b>quy chuẩn đặt tên VTX-SX-HD-11</b>: mỗi mã có hiệu lực ở Danh sách dự án (mã kinh doanh, sản xuất, outsource, bảo hành) có 1 project — tên ={' '}
          <code>[Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH]</code>, key = các mã viết liền (VD 022.688.2 ⇒ 0226882). Thay bước Admin tạo project trên Jira khi nhận đăng ký.
        </span>
      </div>
      <Panel
        title={`Project (${list.length})`}
        icon={FolderKanban}
        noPad
        actions={
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã, tên project, mã dự án" className={`${erp.input} h-7 w-60`} data-testid="proj-search" />
            <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
              <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} data-testid="proj-mine" /> Chỉ project tôi tham gia
            </label>
            <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
              <input type="checkbox" checked={showArch} onChange={(e) => setShowArch(e.target.checked)} /> Hiện project đã lưu trữ
            </label>
          </>
        }
      >
        <div className="overflow-auto">
          <table className={erp.table} data-testid="proj-table">
            <thead>
              <tr>
                {['Project key', 'Tên project (quy chuẩn)', 'Loại mã', 'Loại bảng', 'Project Lead', 'Khối', 'Nhân sự', 'Issue đang mở', 'Sprint đang chạy', 'Vai trò của tôi'].map((h) => (
                  <th key={h} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const rows = list.filter((p) => (p.bizCode || '') === g);
                const title = g ? rows[0].title.split(' — ')[0] : 'Project nội bộ (không gắn mã dự án)';
                const open = !fold[g];
                return (
                  <React.Fragment key={g || '_'}>
                    <tr className="bg-slate-100 cursor-pointer" onClick={() => setFold((f) => ({ ...f, [g]: open }))}>
                      <td colSpan={10} className={`${erp.td} font-semibold text-[#1e3a5f]`}>
                        <span className="inline-flex items-center gap-1.5">
                          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {g && <span className="font-mono">{g}</span>} {title} <span className="font-normal text-slate-500">({rows.length} project)</span>
                        </span>
                      </td>
                    </tr>
                    {open &&
                      rows.map((p) => {
                        const openN = s.issues.filter((i) => i.projectId === p.id && !i.archived && !isDone(s, i)).length;
                        const sp = activeSprint(s, p.id);
                        return (
                          <tr key={p.id} className={`${erp.tr} cursor-pointer ${p.archived ? 'opacity-50' : ''}`} onClick={() => setCurProject(p.id)} data-testid={`proj-${p.key}`}>
                            <td className={`${erp.td} font-mono font-bold text-[#1f5fa8] pl-7`}>{p.key}</td>
                            <td className={`${erp.td} min-w-[220px]`}>
                              <b className="font-mono">{p.name}</b> <span className="text-slate-500">{p.title.includes(' — ') ? '' : p.title}</span>
                              {p.archived && <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Đã lưu trữ</Tag>}
                            </td>
                            <td className={`${erp.td} whitespace-nowrap`}>{p.codeKind ? CODE_KIND_LABEL[p.codeKind] : 'Nội bộ'}</td>
                            <td className={erp.td}>{p.board === 'scrum' ? 'Scrum' : 'Kanban'}</td>
                            <td className={`${erp.td} whitespace-nowrap`}>
                              <span className="inline-flex items-center gap-1.5">
                                <Avatar name={p.lead} size={20} /> {p.lead}
                              </span>
                            </td>
                            <td className={erp.td}>{p.division || ''}</td>
                            <td className={`${erp.td} ${erp.num}`}>{p.members.length}</td>
                            <td className={`${erp.td} ${erp.num}`}>{openN}</td>
                            <td className={`${erp.td} whitespace-nowrap`}>{sp ? `${sp.name.replace(`${p.key} `, '')} · đến ${dmy(sp.end)}` : <span className="text-slate-300">—</span>}</td>
                            <td className={erp.td}>{roleIn(p, user) ? ROLE_LABEL[roleIn(p, user) as ProjRole] : <span className="text-slate-400">Không tham gia</span>}</td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}
              {!list.length && (
                <tr>
                  <td colSpan={10} className={`${erp.td} text-center text-slate-400 py-6`}>
                    Không có project phù hợp{mineOnly ? ' — bỏ tick "Chỉ project tôi tham gia" để xem tất cả' : ''}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {creating && <ProjectForm onClose={() => setCreating(false)} />}
    </ErpPage>
  );
};

/** Đăng ký tạo project (VTX-SX-HD-11 mục 4.1): Tên dự án, Mã dự án, Project Lead, Danh sách nhân sự. */
const ProjectForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const s = useWork();
  const user = useWorkUser();
  const { projects: biz } = useBusinessProjects();
  const [mode, setMode] = useState<'code' | 'internal'>('internal');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [lead, setLead] = useState(user);
  const [team, setTeam] = useState<{ name: string; func: FuncRole }[]>([]);
  const [addN, setAddN] = useState('');
  const [board, setBoard] = useState<'scrum' | 'kanban'>('scrum');
  const [tried, setTried] = useState(false);
  const codeOk = /^\d{3}\.\d{3}(\.\d+){1,2}$/.test(code.trim());
  const key = mode === 'code' ? projectKeyOf(code) : keyFrom(title, s.projects.map((p) => p.key));
  const name = mode === 'code' ? code.trim() : key;
  const bizOf = biz.find((b) => code.startsWith(`${b.masterCode}.`));
  const err =
    !title.trim()
      ? 'Nhập Tên dự án'
      : mode === 'code' && !codeOk
        ? 'Mã dự án theo quy chuẩn [Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH], VD 022.688.2 hoặc 022.688.2.3'
        : s.projects.some((p) => p.key === key)
          ? `Project key ${key} đã tồn tại`
          : !lead
            ? 'Chọn Project Lead'
            : '';
  const save = () => {
    if (err) return setTried(true);
    const id = `p-${Date.now()}`;
    workActions.saveProject(
      user,
      {
        id,
        key,
        name,
        title: title.trim(),
        description: mode === 'code' ? `Đăng ký tạo theo mã ${code}${bizOf ? ` — dự án ${bizOf.masterCode} ${bizOf.name}` : ''}.` : 'Project nội bộ.',
        lead,
        board,
        bizCode: mode === 'code' ? code.split('.').slice(0, 2).join('.') : undefined,
        code: mode === 'code' ? code.trim() : undefined,
        division: bizOf?.division,
        members: [{ name: lead, role: 'admin', func: 'pm' }, ...team.filter((m) => m.name !== lead).map((m) => ({ name: m.name, role: 'member' as ProjRole, func: m.func }))],
        components: [],
        versions: [],
        workflowId: 'EDS_BUG_4DTUP_WF',
        typeWorkflows: { ...DEFAULT_TYPE_WF },
        columns: DEFAULT_COLUMNS,
        wip: {},
        estimate: board === 'kanban' ? 'hours' : 'points',
        seq: 0,
        createdAt: nowIso(),
        createdBy: user,
      },
      true,
    );
    if (board === 'scrum') workActions.createSprint(user, id);
    flash(`Đã tạo project ${key}`);
    setCurProject(id);
    onClose();
  };
  return (
    <WModal
      open
      onClose={onClose}
      title="Đăng ký tạo project"
      width="max-w-2xl"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={save} data-testid="pf-save">
            Tạo project
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <p className="text-[12px] text-slate-500 bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
          Dự án đã cấp mã ở Danh sách dự án tự có project ({biz.filter((b) => b.masterCode).length} dự án có mã), không cần đăng ký. Dùng form này cho project nội bộ hoặc mã chưa có trên iMIS.
        </p>
        <Segmented<'code' | 'internal'> options={[{ key: 'internal', label: 'Project nội bộ' }, { key: 'code', label: 'Theo mã dự án' }]} value={mode} onChange={setMode} />
        <label className="block">
          <span className="text-[12px] text-slate-600">Tên dự án *</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={erp.inputFull} data-testid="pf-name" />
        </label>
        {mode === 'code' && (
          <label className="block">
            <span className="text-[12px] text-slate-600">Mã dự án * <span className="text-slate-400">[Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH]</span></span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="VD 022.688.2" className={`${erp.inputFull} font-mono`} data-testid="pf-code" />
            {bizOf && <span className="text-[11px] text-emerald-700">Thuộc dự án {bizOf.masterCode} — {bizOf.name}</span>}
          </label>
        )}
        <div className="grid grid-cols-2 gap-2 text-[12px] bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
          <span>
            Tên project: <b className="font-mono">{name || '—'}</b>
          </span>
          <span>
            Project key: <b className="font-mono">{key || '—'}</b> · mã issue {key || 'KEY'}-1
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="text-[12px] text-slate-600">Project Lead *</span>
            <select value={lead} onChange={(e) => setLead(e.target.value)} className={`${erp.inputFull} cursor-pointer`}>
              {WORK_PEOPLE.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="text-[12px] text-slate-600">Loại bảng</span>
            <select value={board} onChange={(e) => setBoard(e.target.value as 'scrum' | 'kanban')} className={`${erp.inputFull} cursor-pointer`}>
              <option value="scrum">Scrum — sprint, backlog</option>
              <option value="kanban">Kanban — luồng liên tục</option>
            </select>
          </label>
        </div>
        <div>
          <span className="text-[12px] text-slate-600">Danh sách nhân sự (kèm chức danh — dùng cho người thực hiện workflow)</span>
          <div className="flex gap-1.5 mt-0.5">
            <select value={addN} onChange={(e) => setAddN(e.target.value)} className={`${erp.input} h-7 flex-1 cursor-pointer`} data-testid="pf-add">
              <option value="">— Chọn nhân sự iMIS —</option>
              {WORK_PEOPLE.filter((n) => n !== lead && !team.some((m) => m.name === n)).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <Btn icon={Plus} className="h-7" disabled={!addN} onClick={() => (setTeam([...team, { name: addN, func: 'dev' }]), setAddN(''))}>
              Thêm
            </Btn>
          </div>
          <div className="mt-1.5 space-y-1">
            {team.map((m) => (
              <div key={m.name} className="flex items-center gap-2 text-[12.5px]">
                <Avatar name={m.name} size={20} /> <span className="flex-1">{m.name}</span>
                <select value={m.func} onChange={(e) => setTeam(team.map((x) => (x.name === m.name ? { ...x, func: e.target.value as FuncRole } : x)))} className={`${erp.input} h-7 cursor-pointer`}>
                  {FUNC_ROLES.map((f) => (
                    <option key={f} value={f}>
                      {FUNC_LABEL[f]}
                    </option>
                  ))}
                </select>
                <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setTeam(team.filter((x) => x.name !== m.name))}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
        <p className="text-[11.5px] text-slate-500">Project tạo xong dùng sẵn cấu hình chuẩn: Issue type Epic / Story / Task / Sub-Task / Bug / Sub-Bug; workflow EDS_Simple_WF (Task, Sub-Task) và EDS_BUG_4DTUP_WF (Story, Epic, Bug, Sub-Bug).</p>
        {tried && err && <p className="text-[12px] text-rose-600">{err}</p>}
      </div>
    </WModal>
  );
};

// ==========================================================================
// Không gian làm việc của 1 project
// ==========================================================================
type PTab = 'board' | 'backlog' | 'gantt' | 'issues' | 'reports' | 'settings';
const ProjectWorkspace: React.FC<{ p: WProject; onNavigate?: (p: string) => void }> = ({ p, onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const [tab, setTab] = useState<PTab>(p.board === 'scrum' ? 'backlog' : 'board');
  const role = roleIn(p, user);
  const fn = p.members.find((m) => m.name === user)?.func;
  const { list: pBoards, b } = useProjectBoard(p.id);
  const tabs: { key: PTab; label: string; icon: React.ElementType }[] = [
    ...(b && hasBacklog(b) ? [{ key: 'backlog' as PTab, label: b.type === 'scrum' ? 'Backlog' : 'Kanban backlog', icon: ListOrdered }] : []),
    { key: 'board', label: b?.type === 'kanban' ? 'Board Kanban' : 'Board sprint', icon: Columns3 },
    { key: 'gantt', label: 'Gantt', icon: GanttChart },
    { key: 'issues', label: 'Danh sách issue', icon: LayoutList },
    { key: 'reports', label: 'Báo cáo', icon: BarChart3 },
    { key: 'settings', label: 'Cài đặt project', icon: Cog },
  ];
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar
        onBack={() => setCurProject('')}
        backLabel="Danh sách project"
        crumbs={['iMIS Work', 'Dự án & Board', p.key]}
        title={
          <>
            <span className="font-mono text-[#1f5fa8]">{p.key}</span> {p.name !== p.key && <span className="font-mono">{p.name}</span>}
            {p.title && p.title !== p.name && <span className="text-slate-600 font-semibold text-[15px]">{p.title}</span>}
            {p.archived && <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Đã lưu trữ</Tag>}
          </>
        }
        meta={[
          { label: 'Loại bảng', value: p.board === 'scrum' ? 'Scrum' : 'Kanban' },
          { label: 'Project Lead', value: p.lead },
          ...(p.codeKind ? [{ label: CODE_KIND_LABEL[p.codeKind], value: `${p.code}${p.division ? ` · khối ${p.division}` : ''}` }] : []),
          { label: 'Vai trò của bạn', value: role ? `${ROLE_LABEL[role]}${fn ? ` · ${FUNC_LABEL[fn]}` : ''}` : 'Không tham gia (chỉ xem)' },
          { label: 'Issue', value: s.issues.filter((i) => i.projectId === p.id && !i.archived).length },
        ]}
      />
      <div className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
        <FolderTabs<PTab> tabs={tabs} value={tab} onChange={setTab} />
        <div className="p-3 bg-[#fafbfc]">
          {(tab === 'board' || tab === 'backlog') && pBoards.length > 1 && b && (
            <div className="flex items-center gap-2 mb-2 text-[12.5px]">
              <span className="text-slate-500">Board:</span>
              <BoardPicker value={b.id} onChange={setCurBoard} boards={pBoards} testid="pboard-pick" />
              <span className="text-slate-400">Project có {pBoards.length} board (như Jira: 1 project có thể có cả board Scrum và Kanban)</span>
            </div>
          )}
          {tab === 'board' && b && <BoardView b={b} onBacklog={hasBacklog(b) ? () => setTab('backlog') : undefined} />}
          {tab === 'backlog' && b && (hasBacklog(b) ? <BacklogFor b={b} /> : <BoardView b={b} />)}
          {tab === 'gantt' && <GanttView p={p} />}
          {tab === 'issues' && <IssueTable fixed={{ ...EMPTY_CRITERIA, projects: [p.id] }} hideProject />}
          {tab === 'reports' && <ProjectReports p={p} />}
          {tab === 'settings' && <ProjectSettings p={p} />}
        </div>
      </div>
    </ErpPage>
  );
};


// ==========================================================================
// Báo cáo project (G02, G03)
// ==========================================================================
export const ProjectReports: React.FC<{ p: WProject }> = ({ p }) => {
  const s = useWork();
  const today = todayIso();
  const iss = s.issues.filter((i) => i.projectId === p.id && !i.archived && i.type !== 'Epic');
  const sp = activeSprint(s, p.id);
  const unit = p.estimate === 'hours' ? 'giờ' : 'điểm';
  // Burndown
  const burn = useMemo(() => {
    if (!sp) return null;
    const days = Math.max(1, daysBetween(sp.start, sp.end));
    const labels = Array.from({ length: days + 1 }, (_, k) => dmy(addDays(sp.start, k)).slice(0, 5));
    const inSp = iss.filter((i) => i.sprintId === sp.id && !i.parentId);
    const total = inSp.reduce((t, i) => t + estimateOf(p, i), 0);
    const committed = Math.max(sp.committed || 0, total);
    const ideal = labels.map((_, k) => committed - (committed * k) / days);
    const actual = labels.map((_, k) => {
      const d = addDays(sp.start, k);
      if (d > today) return null;
      const doneBy = inSp.filter((i) => isDone(s, i) && i.resolvedAt && i.resolvedAt.slice(0, 10) <= d).reduce((t, i) => t + estimateOf(p, i), 0);
      return Math.max(0, committed - doneBy);
    });
    return { labels, ideal, actual, committed, todayIndex: daysBetween(sp.start, today) };
  }, [sp, iss, s, p, today]);
  // Velocity
  const closed = s.sprints.filter((x) => x.projectId === p.id && x.state === 'closed').slice(-6);
  const vel = closed.reduce((t, x) => t + (x.completed || 0), 0) / Math.max(1, closed.length);
  // Theo trạng thái
  const wf = workflowOf(s, p);
  const byStatus = wf.statuses.map((st) => ({ label: st.name, value: iss.filter((i) => i.status === st.id || (catOf(s, i) === st.cat && !wf.statuses.some((z) => z.id === i.status) && wf.statuses.find((z) => z.cat === st.cat)?.id === st.id)).length, color: st.cat === 'done' ? CHART.green : st.cat === 'doing' ? CHART.blue : CHART.grey }));
  // Theo người
  const open = iss.filter((i) => !isDone(s, i));
  const people = [...new Set(open.map((i) => i.assignee || 'Chưa giao'))];
  const byPerson = people
    .map((n) => {
      const xs = open.filter((i) => (i.assignee || 'Chưa giao') === n);
      return { label: n, value: xs.length, sub: `${xs.reduce((t, i) => t + estimateOf(p, i), 0)} ${unit}` };
    })
    .sort((a, b) => b.value - a.value);
  // Tạo mới – hoàn thành 6 tuần
  const weeks = Array.from({ length: 6 }, (_, k) => addDays(mondayOf(today), -7 * (5 - k)));
  const created = weeks.map((w) => iss.filter((i) => mondayOf(i.createdAt.slice(0, 10)) === w).length);
  const resolved = weeks.map((w) => iss.filter((i) => i.resolvedAt && mondayOf(i.resolvedAt.slice(0, 10)) === w).length);
  const overdue = open.filter((i) => i.due && i.due < today).length;
  const loggedWeek = iss.reduce((t, i) => t + i.worklogs.filter((w) => mondayOf(w.date) === mondayOf(today)).reduce((a, w) => a + w.hours, 0), 0);
  return (
    <div className="space-y-3" data-testid="proj-reports">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Issue đang mở" value={open.length} sub={`${iss.length} issue (không tính epic)`} />
        <KpiBox label="Quá hạn" value={<span className={overdue ? 'text-rose-700' : ''}>{overdue}</span>} tone={overdue ? 'bad' : 'good'} sub="Chưa xong, đã qua hạn" />
        <KpiBox label={sp ? `Tiến độ ${sp.name}` : 'Sprint đang chạy'} value={burn ? `${burn.committed - (burn.actual.filter((v) => v != null).slice(-1)[0] ?? burn.committed)}/${burn.committed}` : '—'} sub={burn ? `${unit} đã xong` : 'Không có'} />
        <KpiBox label="Velocity trung bình" value={closed.length ? Math.round(vel * 10) / 10 : '—'} sub={`${unit}/sprint · ${closed.length} sprint gần nhất`} />
        <KpiBox label="Giờ log tuần này" value={loggedWeek} sub="Đã đổ vào Timesheet" tone="good" />
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        {burn && (
          <Panel title={`Burndown — ${sp!.name}`} icon={BarChart3} footer={`Số ${unit} còn lại mỗi ngày so với đường lý tưởng. Cam kết khi bắt đầu sprint: ${burn.committed} ${unit}.`}>
            <LineChart labels={burn.labels} todayIndex={burn.todayIndex} yLabel={unit} series={[{ name: 'Lý tưởng', values: burn.ideal, color: CHART.grey, dash: true }, { name: 'Còn lại thực tế', values: burn.actual, color: CHART.red, step: true }]} />
          </Panel>
        )}
        {p.board === 'scrum' && (
          <Panel title="Velocity" icon={BarChart3} footer={`Cam kết và hoàn thành (${unit}) của các sprint đã đóng.`}>
            {closed.length ? <GroupedBars labels={closed.map((x) => x.name.replace(`${p.key} `, ''))} series={[{ name: 'Cam kết', values: closed.map((x) => x.committed || 0), color: CHART.grey }, { name: 'Hoàn thành', values: closed.map((x) => x.completed || 0), color: CHART.green }]} /> : <p className="text-[12px] text-slate-400">Chưa có sprint đã đóng</p>}
          </Panel>
        )}
        <Panel title="Tạo mới – hoàn thành theo tuần" icon={BarChart3} footer="Số issue tạo mới và hoàn thành mỗi tuần (6 tuần gần nhất).">
          <GroupedBars labels={weeks.map((w) => dmy(w).slice(0, 5))} series={[{ name: 'Tạo mới', values: created, color: CHART.red }, { name: 'Hoàn thành', values: resolved, color: CHART.green }]} />
        </Panel>
        <Panel title="Issue theo trạng thái" icon={BarChart3}>
          <HBars rows={byStatus} />
        </Panel>
        <Panel title="Việc đang mở theo người nhận" icon={Users}>
          <HBars rows={byPerson} unit=" issue" />
        </Panel>
      </div>
      <BugQuality p={p} />
    </div>
  );
};

/** Báo cáo chất lượng Bug — dùng các trường công ty bắt buộc nhập (Bug Owner, Cause Category, Severity, Defect type, số lần reopen). */
const BugQuality: React.FC<{ p: WProject }> = ({ p }) => {
  const s = useWork();
  const bugs = s.issues.filter((i) => i.projectId === p.id && !i.archived && isBugType(i.type));
  const resolved = bugs.filter((b) => b.cause);
  const count = <K extends string>(keys: K[], f: (b: (typeof bugs)[number]) => K | undefined | '') => keys.map((k) => ({ label: k, value: bugs.filter((b) => f(b) === k).length })).filter((r) => r.value);
  const byCause = CAUSES.map((c) => ({ label: c.split(':')[0], value: resolved.filter((b) => b.cause === c).length })).filter((r) => r.value).sort((a, b) => b.value - a.value);
  const owners = [...new Set(resolved.map((b) => b.bugOwner).filter(Boolean))];
  const byOwner = owners.map((o) => ({ label: o, value: resolved.filter((b) => b.bugOwner === o).length, sub: `${resolved.filter((b) => b.bugOwner === o).reduce((t, b) => t + b.reopenCount, 0)} reopen` })).sort((a, b) => b.value - a.value);
  const reopened = bugs.filter((b) => b.reopenCount > 0);
  const reopenRate = bugs.length ? Math.round((100 * reopened.length) / bugs.length) : 0;
  const sev = count(SEVERITIES, (b) => b.severity).map((r) => ({ ...r, label: SEVERITY_LABEL[r.label as keyof typeof SEVERITY_LABEL], color: r.label === 'critical' ? CHART.red : r.label === 'major' ? CHART.amber : CHART.blue }));
  const def = count(DEFECT_TYPES, (b) => b.defectType).map((r) => ({ ...r, label: DEFECT_LABEL[r.label as DefectType] }));
  return (
    <div className="space-y-3" data-testid="bug-quality">
      <div className="flex items-center gap-2 text-[13px] font-bold text-[#1e3a5f] pt-2">
        <Bug size={15} className="text-rose-600" /> Chất lượng Bug
        <span className="text-[12px] font-normal text-slate-500">— {bugs.length} bug / sub-bug · {bugs.filter((b) => !isDone(s, b)).length} đang mở · {reopened.length} bug từng reopen ({reopenRate}%) · tổng {bugs.reduce((t, b) => t + b.reopenCount, 0)} lần reopen</span>
      </div>
      <div className="grid lg:grid-cols-2 xl:grid-cols-4 gap-3">
        <Panel title="Theo nguyên nhân gốc (Cause Category)" icon={Bug} className="xl:col-span-2">
          <HBars rows={byCause} unit=" bug" />
        </Panel>
        <Panel title="Theo Bug Owner" icon={Users}>
          <HBars rows={byOwner} unit=" bug" />
        </Panel>
        <Panel title="Severity / Defect type" icon={Bug}>
          <HBars rows={sev} />
          <div className="border-t border-slate-100 my-2" />
          <HBars rows={def} />
        </Panel>
      </div>
    </div>
  );
};

// ==========================================================================
// Cài đặt project
// ==========================================================================
type STab = 'info' | 'members' | 'comp' | 'board' | 'workflow' | 'audit';
const ProjectSettings: React.FC<{ p: WProject }> = ({ p }) => {
  const s = useWork();
  const user = useWorkUser();
  const admin = canAdmin(p, user);
  const [tab, setTab] = useState<STab>('info');
  const [d, setD] = useState<WProject>(p);
  const dirty = JSON.stringify(d) !== JSON.stringify(p);
  const [addName, setAddName] = useState('');
  const [comp, setComp] = useState('');
  const [ver, setVer] = useState({ name: '', date: '' });
  const save = () => {
    if (!d.title.trim()) return flash('Nhập tên dự án', 'error');
    if (!d.members.some((m) => m.role === 'admin')) return flash('Project cần ít nhất 1 Project Admin', 'error');
    if (d.columns.some((c) => !c.name.trim() || !c.statuses.length)) return flash('Mỗi cột board cần tên và ít nhất 1 trạng thái', 'error');
    workActions.saveProject(user, { ...d, title: d.title.trim() }, false);
    flash('Đã lưu cài đặt project');
  };
  return (
    <div className="space-y-3">
      {!admin && <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-[4px] px-3 py-1.5 text-[12px]">Chỉ Quản trị project được sửa cài đặt. Bạn đang xem ở chế độ chỉ đọc.</div>}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<STab>
          options={[
            { key: 'info', label: 'Thông tin' },
            { key: 'members', label: `Thành viên (${d.members.length})` },
            { key: 'comp', label: 'Component & Version' },
            { key: 'board', label: 'Board' },
            { key: 'workflow', label: 'Workflow' },
            { key: 'audit', label: 'Nhật ký' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {admin && tab !== 'workflow' && tab !== 'audit' && tab !== 'board' && (
          <span className="ml-auto flex gap-1.5">
            {dirty && (
              <Btn icon={RotateCcw} onClick={() => setD(p)}>
                Bỏ thay đổi
              </Btn>
            )}
            <Btn variant="primary" icon={Save} disabled={!dirty} onClick={save} data-testid="ps-save">
              Lưu
            </Btn>
          </span>
        )}
      </div>
      {tab === 'info' && (
        <Panel title="Thông tin project" icon={FolderKanban}>
          <div className="grid md:grid-cols-2 gap-x-4 gap-y-2.5 max-w-4xl">
            <label>
              <span className="text-[12px] text-slate-600">Tên project (quy chuẩn)</span>
              <input value={d.name} disabled className={`${erp.inputFull} font-mono`} />
              <span className="text-[11px] text-slate-400">[Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH] — theo mã, không sửa tay.</span>
            </label>
            <label>
              <span className="text-[12px] text-slate-600">Tên dự án</span>
              <input value={d.title} disabled={!admin} onChange={(e) => setD({ ...d, title: e.target.value })} className={erp.inputFull} />
            </label>
            <label>
              <span className="text-[12px] text-slate-600">Mã (key)</span>
              <input value={d.key} disabled className={`${erp.inputFull} font-mono`} />
              <span className="text-[11px] text-slate-400">Không đổi mã sau khi tạo vì mã issue đã dùng mã này.</span>
            </label>
            <label>
              <span className="text-[12px] text-slate-600">Project Lead</span>
              <select value={d.lead} disabled={!admin} onChange={(e) => setD({ ...d, lead: e.target.value })} className={`${erp.inputFull} cursor-pointer`}>
                {d.members.map((m) => (
                  <option key={m.name}>{m.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="text-[12px] text-slate-600">Ước lượng theo</span>
              <select value={d.estimate} disabled={!admin} onChange={(e) => setD({ ...d, estimate: e.target.value as WProject['estimate'] })} className={`${erp.inputFull} cursor-pointer`}>
                <option value="points">Story point</option>
                <option value="hours">Giờ</option>
              </select>
            </label>
            <label className="md:col-span-2">
              <span className="text-[12px] text-slate-600">Mô tả</span>
              <textarea value={d.description} disabled={!admin} onChange={(e) => setD({ ...d, description: e.target.value })} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
            </label>
            <div className="md:col-span-2 text-[12px] text-slate-600">
              Loại bảng: <b>{d.board === 'scrum' ? 'Scrum' : 'Kanban'}</b>
              {d.bizCode ? (
                <>
                  {' '}
                  · Gắn dự án iMIS <b className="font-mono">{d.bizCode}</b>
                  {d.division ? ` (khối ${d.division})` : ''} — tự sinh khi dự án được cấp mã.
                </>
              ) : (
                ' · Project nội bộ (không gắn dự án iMIS).'
              )}{' '}
              Tạo lúc {dt(d.createdAt)} bởi {d.createdBy}.
            </div>
            {admin && (
              <div className="md:col-span-2">
                <Btn
                  icon={Archive}
                  variant={p.archived ? 'default' : 'danger'}
                  onClick={() => {
                    if (!p.archived && !window.confirm(`Lưu trữ project ${p.key}? Project ẩn khỏi danh sách, dữ liệu vẫn giữ.`)) return;
                    workActions.archiveProject(user, p.id, !p.archived);
                    flash(p.archived ? 'Đã khôi phục project' : 'Đã lưu trữ project');
                  }}
                >
                  {p.archived ? 'Khôi phục project' : 'Lưu trữ project'}
                </Btn>
              </div>
            )}
          </div>
        </Panel>
      )}
      {tab === 'members' && (
        <Panel
          title="Thành viên & vai trò"
          icon={Users}
          noPad
          footer="Thành viên lấy từ danh sách nhân sự iMIS (không tạo tài khoản riêng). Project Admin: cấu hình, sprint; Thành viên: tạo / sửa issue; Chỉ xem: không sửa. Chức danh quyết định ai được thực hiện từng bước workflow (VD chỉ QC chuyển Ready for testing → Pass testing)."
        >
          {admin && (
            <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200">
              <select value={addName} onChange={(e) => setAddName(e.target.value)} className={`${erp.input} h-7 cursor-pointer w-64`} data-testid="ps-add-member">
                <option value="">— Chọn nhân sự iMIS —</option>
                {WORK_PEOPLE.filter((n) => !d.members.some((m) => m.name === n)).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <Btn icon={Plus} className="h-7" disabled={!addName} onClick={() => (setD({ ...d, members: [...d.members, { name: addName, role: 'member', func: 'dev' }] }), setAddName(''))}>
                Thêm
              </Btn>
            </div>
          )}
          <table className={erp.table}>
            <thead>
              <tr>
                {['Thành viên', 'Quyền trong project', 'Chức danh (người thực hiện workflow)', 'Issue đang giữ', ''].map((h, k) => (
                  <th key={k} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={d.members} render={(m) => (
                <tr key={m.name} className={erp.tr}>
                  <td className={erp.td}>
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={m.name} size={22} /> {m.name} {m.name === d.lead && <Tag cls="bg-sky-50 text-sky-700 border-sky-200">Project Lead</Tag>}
                    </span>
                  </td>
                  <td className={erp.td}>
                    <select value={m.role} disabled={!admin} onChange={(e) => setD({ ...d, members: d.members.map((x) => (x.name === m.name ? { ...x, role: e.target.value as ProjRole } : x)) })} className={`${erp.input} h-7 cursor-pointer`}>
                      {(['admin', 'member', 'viewer'] as ProjRole[]).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={erp.td}>
                    <select value={m.func || ''} disabled={!admin} onChange={(e) => setD({ ...d, members: d.members.map((x) => (x.name === m.name ? { ...x, func: (e.target.value || undefined) as FuncRole | undefined } : x)) })} className={`${erp.input} h-7 cursor-pointer`} data-testid={`ps-func-${m.name}`}>
                      <option value="">—</option>
                      {FUNC_ROLES.map((f) => (
                        <option key={f} value={f}>
                          {FUNC_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{s.issues.filter((i) => i.projectId === p.id && i.assignee === m.name && !isDone(s, i) && !i.archived).length}</td>
                  <td className={`${erp.td} text-center`}>
                    {admin && m.name !== d.lead && (
                      <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, members: d.members.filter((x) => x.name !== m.name) })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              )} />
            </tbody>
          </table>
        </Panel>
      )}
      {tab === 'comp' && (
        <div className="grid lg:grid-cols-2 gap-3">
          <Panel title="Component" icon={LayoutList}>
            {admin && (
              <div className="flex gap-1.5 mb-2">
                <input value={comp} onChange={(e) => setComp(e.target.value)} placeholder="Tên component" className={`${erp.input} h-7 flex-1`} />
                <Btn icon={Plus} className="h-7" disabled={!comp.trim() || d.components.includes(comp.trim())} onClick={() => (setD({ ...d, components: [...d.components, comp.trim()] }), setComp(''))}>
                  Thêm
                </Btn>
              </div>
            )}
            <div className="space-y-1">
              {d.components.map((c) => (
                <div key={c} className="flex items-center gap-2 px-2 py-1 border border-slate-200 rounded text-[12.5px]">
                  <span className="flex-1">{c}</span>
                  <span className="text-slate-400 text-[11.5px]">{s.issues.filter((i) => i.projectId === p.id && i.components.includes(c)).length} issue</span>
                  {admin && (
                    <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, components: d.components.filter((x) => x !== c) })}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {!d.components.length && <p className="text-[12px] text-slate-400">Chưa có component</p>}
            </div>
          </Panel>
          <Panel title="Version / Release" icon={LayoutList}>
            {admin && (
              <div className="flex gap-1.5 mb-2">
                <input value={ver.name} onChange={(e) => setVer({ ...ver, name: e.target.value })} placeholder="VD v1.2" className={`${erp.input} h-7 w-32`} />
                <input type="date" value={ver.date} onChange={(e) => setVer({ ...ver, date: e.target.value })} className={`${erp.input} h-7`} />
                <Btn icon={Plus} className="h-7" disabled={!ver.name.trim() || d.versions.some((v) => v.name === ver.name.trim())} onClick={() => (setD({ ...d, versions: [...d.versions, { name: ver.name.trim(), date: ver.date }] }), setVer({ name: '', date: '' }))}>
                  Thêm
                </Btn>
              </div>
            )}
            <table className={erp.table}>
              <thead>
                <tr>
                  {['Version', 'Ngày phát hành', 'Issue', 'Đã phát hành', ''].map((h, k) => (
                    <th key={k} className={erp.th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={d.versions} render={(v) => {
                  const xs = s.issues.filter((i) => i.projectId === p.id && i.fixVersion === v.name && !i.archived);
                  return (
                    <tr key={v.name} className={erp.tr}>
                      <td className={`${erp.td} font-semibold`}>{v.name}</td>
                      <td className={erp.td}>{dmy(v.date || '')}</td>
                      <td className={`${erp.td} ${erp.num}`}>
                        {xs.filter((i) => isDone(s, i)).length}/{xs.length}
                      </td>
                      <td className={`${erp.td} text-center`}>
                        <input type="checkbox" checked={!!v.released} disabled={!admin} onChange={(e) => setD({ ...d, versions: d.versions.map((x) => (x.name === v.name ? { ...x, released: e.target.checked } : x)) })} />
                      </td>
                      <td className={`${erp.td} text-center`}>
                        {admin && (
                          <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setD({ ...d, versions: d.versions.filter((x) => x.name !== v.name) })}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                }} />
              </tbody>
            </table>
          </Panel>
        </div>
      )}
      {tab === 'board' && <ProjectBoards p={p} admin={admin} />}
      {tab === 'workflow' && <WorkflowEditor p={p} admin={admin} />}
      {tab === 'audit' && (
        <Panel title="Nhật ký project" icon={History} noPad>
          <table className={erp.table}>
            <thead>
              <tr>
                {['Thời gian', 'Người thực hiện', 'Thao tác', 'Nội dung'].map((h) => (
                  <th key={h} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={s.audit
                .filter((a) => a.projectId === p.id)
                } render={(a, k) => (
                  <tr key={k} className={erp.tr}>
                    <td className={`${erp.td} whitespace-nowrap`}>{dt(a.at)}</td>
                    <td className={erp.td}>{a.by}</td>
                    <td className={`${erp.td} font-semibold whitespace-nowrap`}>{a.action}</td>
                    <td className={erp.td}>{a.detail}</td>
                  </tr>
                )} />
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
};

/** Board của project: danh sách board (Scrum / Kanban) + cấu hình board đang chọn (cột, WIP, swimlane, quick filter…). */
const ProjectBoards: React.FC<{ p: WProject; admin: boolean }> = ({ p, admin }) => {
  const s = useWork();
  const { list, b } = useProjectBoard(p.id);
  const [creating, setCreating] = useState(false);
  return (
    <div className="space-y-3">
      <Panel
        title={`Board của project (${list.length})`}
        icon={Columns3}
        noPad
        actions={
          admin && (
            <Btn icon={Plus} className="h-7" onClick={() => setCreating(true)} data-testid="pb-new">
              Tạo board
            </Btn>
          )
        }
      >
        <table className={erp.table}>
          <thead>
            <tr>
              {['Board', 'Loại', 'Cột', 'Quick filter', 'Swimlane', 'Quản trị board', ''].map((h, k) => (
                <th key={k} className={erp.th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <PagedRows rows={list} render={(x) => (
              <tr key={x.id} className={`${erp.tr} ${b?.id === x.id ? '!bg-[#deebff]' : ''}`}>
                <td className={`${erp.td} font-semibold`}>{x.name}</td>
                <td className={erp.td}>{x.type === 'scrum' ? 'Scrum' : `Kanban${x.kanbanBacklog ? ' + backlog' : ''}`}</td>
                <td className={erp.td}>{x.columns.map((c) => c.name + (c.max ? ` (max ${c.max})` : '')).join(' · ')}</td>
                <td className={`${erp.td} ${erp.num}`}>{x.quickFilters.length}</td>
                <td className={erp.td}>{x.swimlane === 'none' ? 'Không' : x.swimlane === 'story' ? 'Story' : x.swimlane === 'assignee' ? 'Người nhận' : x.swimlane === 'epic' ? 'Epic' : `Ưu tiên (${x.lanes.map((l) => l.name).join(', ')})`}</td>
                <td className={erp.td}>{x.admins.join(', ')}</td>
                <td className={`${erp.td} text-center`}>
                  <Btn className="h-7" onClick={() => setCurBoard(x.id)} data-testid={`pb-cfg-${x.id}`}>
                    Cấu hình
                  </Btn>
                </td>
              </tr>
            )} />
          </tbody>
        </table>
      </Panel>
      {b && <BoardConfig key={b.id} b={b} />}
      {creating && <CreateBoardModal projectId={p.id} onClose={() => setCreating(false)} onCreated={(id) => (setCurBoard(id), setCreating(false))} />}
    </div>
  );
};

/** Sơ đồ workflow (SVG): trạng thái theo lưới, mũi tên bước chuyển; "All" = chuyển được từ mọi trạng thái. */
const WorkflowDiagram: React.FC<{ w: Workflow }> = ({ w }) => {
  const pos: Record<string, [number, number]> =
    w.statuses.length > 7
      ? { open: [1, 0], reopened: [0, 0], inprogress: [2, 1], rejected: [3, 1], resolved: [2, 2], rft: [2, 3], passtest: [1, 3], rfuat: [1, 4], passuat: [1, 5], rfprod: [1, 6], closed: [3, 6] }
      : { open: [1, 0], reopened: [0, 0], inprogress: [1, 1], rejected: [2, 1], resolved: [1, 2], closed: [0, 2] };
  const W = 170;
  const H = 52;
  const bw = 136;
  const bh = 26;
  let extra = 0;
  const xy = (id: string): [number, number] => {
    const pp = pos[id] || [4, extra++];
    return [20 + pp[0] * W, 14 + pp[1] * H];
  };
  const cols = Math.max(...w.statuses.map((x) => (pos[x.id] || [4, 0])[0])) + 1;
  const rows = Math.max(...w.statuses.map((x) => (pos[x.id] || [0, 0])[1])) + 1;
  const fill: Record<StatusCat, string> = { todo: '#42526e', doing: '#0052cc', done: '#00875a' };
  const edges = w.transitions.filter((t) => t.from !== '*');
  const alls = [...new Set(w.transitions.filter((t) => t.from === '*').map((t) => t.to))];
  return (
    <svg viewBox={`0 0 ${cols * W + 70} ${rows * H + 20}`} className="w-full max-w-[760px] h-auto" role="img">
      <defs>
        <marker id={`ah-${w.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#97a0af" />
        </marker>
      </defs>
      {edges.map((t) => {
        const [x1, y1] = xy(t.from);
        const [x2, y2] = xy(t.to);
        const a = { x: x1 + bw / 2, y: y1 + bh / 2 };
        const b = { x: x2 + bw / 2, y: y2 + bh / 2 };
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const sx = Math.abs(dx) * bh > Math.abs(dy) * bw ? (bw / 2) / Math.abs(dx || 1) : (bh / 2) / Math.abs(dy || 1);
        return <line key={t.id} x1={a.x + dx * sx} y1={a.y + dy * sx} x2={b.x - dx * sx} y2={b.y - dy * sx} stroke="#c1c7d0" strokeWidth={1.4} markerEnd={`url(#ah-${w.id})`} />;
      })}
      {w.statuses.map((x) => {
        const [x0, y0] = xy(x.id);
        return (
          <g key={x.id}>
            <rect x={x0} y={y0} width={bw} height={bh} rx={3} fill={fill[x.cat]} />
            <text x={x0 + bw / 2} y={y0 + bh / 2 + 4} fontSize={10.5} fontWeight={700} fill="#fff" textAnchor="middle">
              {x.name.toUpperCase()}
            </text>
            {alls.includes(x.id) && (
              <g>
                <rect x={x0 + bw + 6} y={y0 + 6} width={22} height={14} rx={2} fill="#172b4d" />
                <text x={x0 + bw + 17} y={y0 + 16} fontSize={9} fontWeight={700} fill="#fff" textAnchor="middle">
                  All
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};

/** Workflow theo tài liệu công ty: chọn workflow (EDS_BUG_4DTUP_WF / EDS_Simple_WF), sửa trạng thái, bước chuyển, người thực hiện, màn chuyển bước, điều kiện. */
const WorkflowEditor: React.FC<{ p: WProject; admin: boolean }> = ({ p, admin }) => {
  const s = useWork();
  const user = useWorkUser();
  const wfs = [workflowOf(s, p, 'Bug'), workflowOf(s, p, 'Task')];
  const [sel, setSel] = useState(wfs[0].id);
  const wf = s.workflows.find((x) => x.id === sel) || wfs[0];
  const [w, setW] = useState<Workflow>(wf);
  React.useEffect(() => setW(wf), [wf]);
  const dirty = JSON.stringify(w) !== JSON.stringify(wf);
  const shared = s.projects.filter((x) => x.id !== p.id && (x.workflowId === wf.id || Object.values(x.typeWorkflows).includes(wf.id))).length;
  const used = (id: string) => s.issues.filter((i) => i.projectId === p.id && i.status === id && !i.archived && workflowOf(s, p, i.type).id === wf.id).length;
  const setT = (id: string, patch: Partial<Transition>) => setW({ ...w, transitions: w.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const sName = (id: string) => (id === '*' ? 'All (mọi trạng thái)' : w.statuses.find((x) => x.id === id)?.name || id);
  const save = () => {
    if (w.statuses.some((x) => !x.name.trim())) return flash('Tên trạng thái không được trống', 'error');
    if (w.transitions.some((t) => !t.actors.length)) return flash('Mỗi bước chuyển cần ít nhất 1 người thực hiện', 'error');
    // Workflow dùng chung ⇒ lưu thành bản riêng của project
    const own = shared ? { ...w, id: `${wf.id}-${p.key}`, name: `${wf.name} (${p.key})` } : w;
    workActions.saveWorkflow(user, p.id, own);
    if (own.id !== wf.id) {
      const isMain = p.workflowId === wf.id;
      const tw = Object.fromEntries(Object.entries(p.typeWorkflows).map(([k, v]) => [k, v === wf.id ? own.id : v]));
      workActions.saveProject(user, { ...p, workflowId: isMain ? own.id : p.workflowId, typeWorkflows: tw }, false);
      setSel(own.id);
    }
    flash(shared ? `Đã lưu workflow riêng "${own.name}" cho ${p.key} — không ảnh hưởng ${shared} project khác` : `Đã lưu ${own.name}`);
  };
  const ch = 'inline-flex items-center gap-1 mr-2 text-[11.5px] whitespace-nowrap';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <Segmented<string> options={wfs.map((x) => ({ key: x.id, label: `${x.name} — ${x.appliesTo}` }))} value={sel} onChange={(k) => (dirty && !window.confirm('Bỏ thay đổi chưa lưu?') ? null : setSel(k))} />
        {shared > 0 && <span className="text-amber-700">Dùng chung với {shared} project khác — lưu sẽ tạo bản riêng cho {p.key}.</span>}
        {admin && (
          <span className="ml-auto flex gap-1.5">
            {dirty && (
              <Btn icon={RotateCcw} onClick={() => setW(wf)}>
                Bỏ thay đổi
              </Btn>
            )}
            <Btn variant="primary" icon={Save} disabled={!dirty} onClick={save} data-testid="wf-save">
              Lưu workflow
            </Btn>
          </span>
        )}
      </div>
      <div className="grid min-[1900px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <Panel title={`Lưu đồ: ${w.name}`} icon={Columns3} footer="Xám: chưa làm · xanh dương: đang làm · xanh lá: hoàn thành. Ô All: chuyển được từ mọi trạng thái (Reopen, Reject).">
          <WorkflowDiagram w={w} />
        </Panel>
        <Panel
          title="Trạng thái"
          icon={Columns3}
          noPad
          actions={
            admin && (
              <Btn icon={Plus} className="h-7" onClick={() => setW({ ...w, statuses: [...w.statuses, { id: `st-${Date.now()}`, name: 'New status', cat: 'doing' }] })} data-testid="wf-add-status">
                Thêm trạng thái
              </Btn>
            )
          }
        >
          <table className={erp.table}>
            <thead>
              <tr>
                {['Trạng thái', 'Nhóm', 'Issue', ''].map((h, k) => (
                  <th key={k} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {w.statuses.map((st) => (
                <tr key={st.id} className={erp.tr}>
                  <td className={erp.td}>
                    <input value={st.name} disabled={!admin} onChange={(e) => setW({ ...w, statuses: w.statuses.map((x) => (x.id === st.id ? { ...x, name: e.target.value } : x)) })} className={`${erp.inputFull} h-7`} />
                  </td>
                  <td className={erp.td}>
                    <select value={st.cat} disabled={!admin} onChange={(e) => setW({ ...w, statuses: w.statuses.map((x) => (x.id === st.id ? { ...x, cat: e.target.value as StatusCat } : x)) })} className={`h-7 rounded-[3px] border px-1 text-[11.5px] font-bold cursor-pointer ${CAT_CLS[st.cat]}`}>
                      {(['todo', 'doing', 'done'] as StatusCat[]).map((c) => (
                        <option key={c} value={c}>
                          {CAT_LABEL[c]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{used(st.id)}</td>
                  <td className={`${erp.td} text-center`}>
                    {admin && (
                      <button
                        type="button"
                        className="text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        disabled={used(st.id) > 0}
                        title={used(st.id) ? 'Còn issue ở trạng thái này' : 'Bỏ trạng thái'}
                        onClick={() => setW({ ...w, statuses: w.statuses.filter((x) => x.id !== st.id), transitions: w.transitions.filter((t) => t.from !== st.id && t.to !== st.id) })}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <Panel
        title="Bước chuyển, người thực hiện & màn chuyển bước"
        icon={ListOrdered}
        noPad
        actions={
          admin && (
            <Btn icon={Plus} className="h-7" onClick={() => setW({ ...w, transitions: [...w.transitions, { id: `t-${Date.now()}`, from: w.statuses[0].id, to: w.statuses[1]?.id || w.statuses[0].id, name: 'New transition', actors: ['pm'], require: [] }] })} data-testid="wf-add-tr">
              Thêm bước chuyển
            </Btn>
          )
        }
        footer="Người thực hiện: Reporter / Assignee của issue hoặc chức danh trong project. Màn chuyển bước: các trường phải nhập khi chuyển (Bug Owner, Cause Category, mô tả fix chỉ áp dụng Bug / Sub-Bug). Giao cho: bắt buộc chọn người nhận có chức danh này. Điều kiện Defect type: Bug chỉ được Close ở bước đúng loại."
      >
        <div className="overflow-auto">
          <table className={erp.table} data-testid="wf-transitions">
            <thead>
              <tr>
                {['Bước', 'Từ', 'Sang', 'Người thực hiện', 'Màn chuyển bước (bắt buộc nhập)', 'Giao cho', 'Điều kiện Defect type', ''].map((h, k) => (
                  <th key={k} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {w.transitions.map((t) => (
                <tr key={t.id} className={erp.tr}>
                  <td className={erp.td}>
                    <input value={t.name} disabled={!admin} onChange={(e) => setT(t.id, { name: e.target.value })} className={`${erp.inputFull} h-7 min-w-[120px]`} />
                    {t.reopen && <span className="text-[10.5px] text-rose-700">Đếm số lần reopen</span>}
                  </td>
                  <td className={erp.td}>
                    <select value={t.from} disabled={!admin} onChange={(e) => setT(t.id, { from: e.target.value })} className={`${erp.input} h-7 cursor-pointer`} title={sName(t.from)}>
                      <option value="*">All</option>
                      {w.statuses.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={erp.td}>
                    <select value={t.to} disabled={!admin} onChange={(e) => setT(t.id, { to: e.target.value })} className={`${erp.input} h-7 cursor-pointer`}>
                      {w.statuses.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${erp.td} min-w-[230px]`}>
                    {ACTORS.map((a: Actor) => (
                      <label key={a} className={ch}>
                        <input type="checkbox" disabled={!admin} checked={t.actors.includes(a)} onChange={(e) => setT(t.id, { actors: e.target.checked ? [...t.actors, a] : t.actors.filter((x) => x !== a) })} />
                        {a === 'pm' ? 'PM/TL' : a === 'devops' ? 'DevOps' : a === 'ba' ? 'BA' : ACTOR_LABEL[a]}
                      </label>
                    ))}
                  </td>
                  <td className={`${erp.td} min-w-[230px]`}>
                    {(['assignee', 'resolution', 'bugOwner', 'cause', 'fixNote', 'reason'] as ReqField[]).map((f) => (
                      <label key={f} className={ch} title={REQ_LABEL[f]}>
                        <input type="checkbox" disabled={!admin} checked={t.require.includes(f)} onChange={(e) => setT(t.id, { require: e.target.checked ? [...t.require, f] : t.require.filter((x) => x !== f) })} />
                        {f === 'assignee' ? 'Assignee' : f === 'resolution' ? 'Resolution' : f === 'bugOwner' ? 'Bug Owner' : f === 'cause' ? 'Cause' : f === 'fixNote' ? 'Mô tả fix' : 'Lý do'}
                      </label>
                    ))}
                  </td>
                  <td className={erp.td}>
                    <select value={t.assignRole || ''} disabled={!admin} onChange={(e) => setT(t.id, { assignRole: (e.target.value || undefined) as FuncRole | undefined })} className={`${erp.input} h-7 cursor-pointer`}>
                      <option value="">—</option>
                      {FUNC_ROLES.map((f) => (
                        <option key={f} value={f}>
                          {FUNC_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${erp.td} min-w-[170px]`}>
                    {t.to === 'closed' || t.defects ? (
                      DEFECT_TYPES.map((dd) => (
                        <label key={dd} className={ch}>
                          <input
                            type="checkbox"
                            disabled={!admin}
                            checked={!t.defects || t.defects.includes(dd)}
                            onChange={(e) => {
                              const cur = t.defects || [...DEFECT_TYPES];
                              const nx = e.target.checked ? [...cur, dd] : cur.filter((x) => x !== dd);
                              setT(t.id, { defects: nx.length === DEFECT_TYPES.length ? undefined : nx });
                            }}
                          />
                          {DEFECT_LABEL[dd].replace('Bug ', '')}
                        </label>
                      ))
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className={`${erp.td} text-center`}>
                    {admin && (
                      <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setW({ ...w, transitions: w.transitions.filter((x) => x.id !== t.id) })}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
