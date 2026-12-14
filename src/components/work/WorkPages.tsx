/**
 * iMIS Work — Việc của tôi (G01, H01–H03, I01), Tìm kiếm issue (F01–F04), So sánh với Jira hiện tại.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Bell, CalendarClock, ChevronLeft, ChevronRight, Clock, Download, Filter, GitCompare, Inbox, Save, Search, Share2, Star, Trash2 } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, KpiBox, Panel, Tag, erp } from '../erp/Erp';
import {
  CAT_LABEL, Criteria, EMPTY_CRITERIA, ISSUE_TYPES, Issue, IssueType, PRIORITIES, PRIORITY_LABEL, Priority, SavedFilter, StatusCat, WORK_PEOPLE,
  addDays, catOf, dmy, dt, estimateOf, getPrefs, isDone, loggedOf, matchCriteria, mondayOf, openIssue, projectOf, setCurProject, statusOf, timesheetRows, todayIso, useWork, useWorkUser, workActions,
} from '../../work/workStore';
import { Avatar, IssueKey, IssueRow, PriorityIcon, StatusLozenge, TypeIcon, WorkToolbar, flash } from './workUi';

import { PagedRows } from '../erp/Paging';
// ==========================================================================
// Bảng issue theo bộ lọc (dùng ở Tìm kiếm và tab Danh sách issue của project)
// ==========================================================================
const sortKeys = { key: 'Mã', summary: 'Tiêu đề', status: 'Trạng thái', priority: 'Ưu tiên', assignee: 'Người nhận', due: 'Hạn', updatedAt: 'Cập nhật' } as const;
type SortK = keyof typeof sortKeys;
export const IssueTable: React.FC<{ fixed?: Criteria; hideProject?: boolean }> = ({ fixed, hideProject }) => {
  const s = useWork();
  const user = useWorkUser();
  const [c, setC] = useState<Criteria>(fixed || EMPTY_CRITERIA);
  const [sort, setSort] = useState<{ k: SortK; asc: boolean }>({ k: 'updatedAt', asc: false });
  const [saveName, setSaveName] = useState('');
  const rows = useMemo(() => {
    const xs = s.issues.filter((i) => matchCriteria(s, c, i));
    const val = (i: Issue): string | number =>
      sort.k === 'key' ? `${i.projectId}${String(Number(i.key.split('-')[1])).padStart(6, '0')}` : sort.k === 'status' ? statusOf(s, i).name : sort.k === 'priority' ? PRIORITIES.indexOf(i.priority) : sort.k === 'due' ? i.due || '9999' : (i[sort.k] as string) || '';
    return xs.sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * (sort.asc ? 1 : -1));
  }, [s, c, sort]);
  const people = [...new Set([...WORK_PEOPLE, ...s.issues.map((i) => i.assignee).filter(Boolean)])];
  const myFilters = s.filters.filter((f) => f.owner === user || f.shared);
  const toggle = <K extends 'types' | 'cats' | 'priorities' | 'assignees' | 'labels' | 'projects'>(k: K, v: Criteria[K][number]) =>
    setC((x) => ({ ...x, [k]: (x[k] as string[]).includes(v as string) ? (x[k] as string[]).filter((y) => y !== v) : [...(x[k] as string[]), v] }));
  const exportXlsx = () => {
    const head = ['Mã', 'Loại', 'Tiêu đề', 'Project', 'Trạng thái', 'Nhóm trạng thái', 'Ưu tiên', 'Người nhận', 'Người giao', 'Sprint', 'Epic', 'Ước lượng', 'Giờ đã log', 'Hạn', 'Nhãn', 'Tạo', 'Cập nhật', 'Hoàn thành'];
    const body = rows.map((i) => {
      const p = projectOf(s, i.projectId);
      return [i.key, i.type, i.summary, p?.name || '', statusOf(s, i).name, CAT_LABEL[catOf(s, i)], PRIORITY_LABEL[i.priority], i.assignee, i.reporter, s.sprints.find((x) => x.id === i.sprintId)?.name || '', s.issues.find((x) => x.id === i.epicId)?.summary || '', estimateOf(p, i) || '', loggedOf(i), dmy(i.due), i.labels.join(', '), dt(i.createdAt), dt(i.updatedAt), dt(i.resolvedAt)];
    });
    const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
    ws['!cols'] = [10, 9, 50, 30, 14, 12, 10, 18, 18, 16, 30, 9, 9, 11, 16, 16, 16, 16].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Issue');
    XLSX.writeFile(wb, `iMIS-Work_issue_${todayIso()}.xlsx`);
    flash(`Đã xuất ${rows.length} issue ra Excel`);
  };
  const chip = (on: boolean, label: React.ReactNode, onClick: () => void, tid?: string, key?: string) => (
    <button key={key || tid} type="button" onClick={onClick} className={`h-6 px-2 rounded-[3px] border text-[11.5px] inline-flex items-center gap-1 ${on ? 'bg-[#deebff] border-[#4c9aff] text-[#0747a6] font-semibold' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`} data-testid={tid}>
      {label}
    </button>
  );
  const th = (k: SortK) => (
    <th className={`${erp.th} cursor-pointer select-none`} onClick={() => setSort((x) => ({ k, asc: x.k === k ? !x.asc : true }))}>
      {sortKeys[k]} {sort.k === k ? (sort.asc ? '▲' : '▼') : ''}
    </th>
  );
  return (
    <div className="space-y-2.5">
      <div className="bg-white border border-slate-300 rounded-[4px] p-3 space-y-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={c.text} onChange={(e) => setC({ ...c, text: e.target.value })} placeholder="Tìm mã, tiêu đề…" className={`${erp.input} h-7 w-64 pl-7`} data-testid="it-text" />
          </span>
          {!hideProject && (
            <select value="" onChange={(e) => e.target.value && toggle('projects', e.target.value)} className={`${erp.input} h-7 cursor-pointer`} data-testid="it-project">
              <option value="">+ Project</option>
              {s.projects.filter((p) => !c.projects.includes(p.id)).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} — {p.name}
                </option>
              ))}
            </select>
          )}
          <select value="" onChange={(e) => e.target.value && toggle('assignees', e.target.value)} className={`${erp.input} h-7 cursor-pointer`} data-testid="it-assignee">
            <option value="">+ Người nhận</option>
            <option value={user}>Tôi ({user})</option>
            <option value="(Chưa giao)">Chưa giao</option>
            {people.filter((n) => !c.assignees.includes(n)).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <select value={c.sprint} onChange={(e) => setC({ ...c, sprint: e.target.value as Criteria['sprint'] })} className={`${erp.input} h-7 cursor-pointer`}>
            <option value="">Mọi sprint</option>
            <option value="active">Sprint đang chạy</option>
            <option value="none">Chưa vào sprint</option>
          </select>
          <select value={c.updatedDays} onChange={(e) => setC({ ...c, updatedDays: Number(e.target.value) })} className={`${erp.input} h-7 cursor-pointer`}>
            <option value={0}>Cập nhật: mọi lúc</option>
            <option value={1}>Trong 1 ngày</option>
            <option value={7}>Trong 7 ngày</option>
            <option value={30}>Trong 30 ngày</option>
          </select>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={c.onlyOpen} onChange={(e) => setC({ ...c, onlyOpen: e.target.checked })} data-testid="it-open" /> Chỉ issue chưa xong
          </label>
          <span className="ml-auto flex items-center gap-1.5">
            <Btn icon={Download} className="h-7" onClick={exportXlsx} data-testid="it-export">
              Xuất Excel
            </Btn>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-slate-500 w-16">Loại</span>
          {ISSUE_TYPES.map((t) => chip(c.types.includes(t), <><TypeIcon type={t} size={13} /> {t}</>, () => toggle('types', t), `it-type-${t}`))}
          <span className="text-slate-500 ml-3">Trạng thái</span>
          {(['todo', 'doing', 'done'] as StatusCat[]).map((k) => chip(c.cats.includes(k), CAT_LABEL[k], () => toggle('cats', k), `it-cat-${k}`))}
          <span className="text-slate-500 ml-3">Ưu tiên</span>
          {PRIORITIES.map((pr) => chip(c.priorities.includes(pr), <><PriorityIcon p={pr} /> {PRIORITY_LABEL[pr]}</>, () => toggle('priorities', pr), undefined, `pr-${pr}`))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-slate-500 w-16">Nhãn</span>
          {s.labels.map((l) => chip(c.labels.includes(l), l, () => toggle('labels', l), undefined, `lb-${l}`))}
        </div>
        {(c.projects.length > 0 || c.assignees.length > 0) && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-slate-500 w-16">Đang lọc</span>
            {!hideProject &&
              c.projects.map((id) => (
                <span key={id} className="h-6 px-2 rounded bg-slate-100 inline-flex items-center gap-1">
                  {projectOf(s, id)?.key}
                  <button type="button" onClick={() => toggle('projects', id)}>
                    ×
                  </button>
                </span>
              ))}
            {c.assignees.map((n) => (
              <span key={n} className="h-6 px-2 rounded bg-slate-100 inline-flex items-center gap-1">
                {n}
                <button type="button" onClick={() => toggle('assignees', n)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {!hideProject && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <Star size={13} className="text-amber-500" />
            <span className="text-slate-500">Bộ lọc đã lưu:</span>
            {myFilters.map((f) => (
              <span key={f.id} className="inline-flex items-center h-6 rounded border border-slate-300 bg-white overflow-hidden">
                <button type="button" className="px-2 hover:bg-[#eaf2fc]" onClick={() => setC({ ...EMPTY_CRITERIA, ...f.criteria })} data-testid={`flt-${f.name}`}>
                  {f.name}
                  {f.shared && <Share2 size={10} className="inline ml-1 text-slate-400" />}
                </button>
                {f.owner === user && (
                  <button type="button" className="px-1 border-l border-slate-200 text-slate-400 hover:text-rose-600" onClick={() => workActions.deleteFilter(f.id)} title="Xoá bộ lọc">
                    <Trash2 size={11} />
                  </button>
                )}
              </span>
            ))}
            <input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Tên bộ lọc mới" className={`${erp.input} h-6 w-40 text-[11.5px] ml-2`} data-testid="flt-name" />
            {[false, true].map((shared) => (
              <Btn
                key={String(shared)}
                icon={shared ? Share2 : Save}
                className="h-6 text-[11.5px]"
                disabled={!saveName.trim()}
                onClick={() => {
                  const f: SavedFilter = { id: `f-${Date.now()}`, name: saveName.trim(), owner: user, shared, criteria: c };
                  workActions.saveFilter(f);
                  setSaveName('');
                  flash(`Đã lưu bộ lọc "${f.name}"${shared ? ' và chia sẻ cho mọi người' : ''}`);
                }}
                data-testid={shared ? 'flt-share' : 'flt-save'}
              >
                {shared ? 'Lưu & chia sẻ' : 'Lưu riêng'}
              </Btn>
            ))}
            {JSON.stringify(c) !== JSON.stringify(fixed || EMPTY_CRITERIA) && (
              <button type="button" className="text-[#1f5fa8] hover:underline ml-1" onClick={() => setC(fixed || EMPTY_CRITERIA)}>
                Xoá lọc
              </button>
            )}
          </div>
        )}
      </div>
      <div className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
        <div className="px-3 py-1.5 text-[12px] text-slate-500 border-b border-slate-200">{rows.length} issue</div>
        <div className="overflow-auto max-h-[calc(100vh-360px)]">
          <table className={erp.table} data-testid="it-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={erp.th}>Loại</th>
                {th('key')}
                {th('summary')}
                {!hideProject && <th className={erp.th}>Project</th>}
                {th('status')}
                {th('priority')}
                {th('assignee')}
                <th className={erp.th}>Sprint</th>
                <th className={erp.th}>Ước lượng</th>
                <th className={erp.th}>Giờ log</th>
                {th('due')}
                {th('updatedAt')}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(i) => {
                const p = projectOf(s, i.projectId);
                return (
                  <tr key={i.id} className={`${erp.tr} cursor-pointer`} onClick={() => openIssue(i.id)}>
                    <td className={`${erp.td} text-center`}>
                      <TypeIcon type={i.type} />
                    </td>
                    <td className={erp.td}>
                      <IssueKey issue={i} strike={isDone(s, i)} />
                    </td>
                    <td className={`${erp.td} min-w-[260px]`}>{i.summary}</td>
                    {!hideProject && <td className={`${erp.td} whitespace-nowrap text-slate-600`}>{p?.key}</td>}
                    <td className={erp.td}>
                      <StatusLozenge issue={i} />
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      <PriorityIcon p={i.priority} withLabel />
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Avatar name={i.assignee} size={20} /> {i.assignee || <span className="text-slate-400">Chưa giao</span>}
                      </span>
                    </td>
                    <td className={`${erp.td} whitespace-nowrap text-slate-600`}>{s.sprints.find((x) => x.id === i.sprintId)?.name.replace(`${p?.key} `, '') || ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{estimateOf(p, i) || ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{loggedOf(i) || ''}</td>
                    <td className={`${erp.td} whitespace-nowrap ${i.due && !isDone(s, i) && i.due < todayIso() ? 'text-rose-700 font-semibold' : ''}`}>{dmy(i.due)}</td>
                    <td className={`${erp.td} whitespace-nowrap text-slate-500`}>{dt(i.updatedAt)}</td>
                  </tr>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={12} className={`${erp.td} text-center text-slate-400 py-6`}>
                    Không có issue phù hợp
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const WorkSearchPage: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => (
  <ErpPage>
    <WorkToolbar onNavigate={onNavigate} />
    <ErpTitleBar crumbs={['iMIS Work · Quản lý công việc', 'Tìm kiếm issue']} title="Tìm kiếm issue" />
    <IssueTable />
    <p className="text-[11.5px] text-slate-500">Bộ lọc nhiều điều kiện thay JQL ở MVP; ô truy vấn kiểu JQL rút gọn làm ở giai đoạn 2 (F05). Bấm tiêu đề cột để sắp xếp.</p>
  </ErpPage>
);

// ==========================================================================
// Việc của tôi
// ==========================================================================
type MTab = 'assigned' | 'due' | 'recent' | 'watching' | 'reported';
export const MyWorkPage: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => {
  const s = useWork();
  const user = useWorkUser();
  const today = todayIso();
  const [tab, setTab] = useState<MTab>('assigned');
  const [week, setWeek] = useState(mondayOf(today));
  const mine = s.issues.filter((i) => !i.archived && i.type !== 'Epic');
  const assigned = mine.filter((i) => i.assignee === user && !isDone(s, i));
  const dueSoon = assigned.filter((i) => i.due && i.due <= addDays(today, 7)).sort((a, b) => a.due.localeCompare(b.due));
  const overdue = assigned.filter((i) => i.due && i.due < today);
  const recent = mine.filter((i) => (i.assignee === user || i.reporter === user || i.watchers.includes(user)) && i.updatedAt.slice(0, 10) >= addDays(today, -7)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const watching = mine.filter((i) => i.watchers.includes(user) && i.assignee !== user && !isDone(s, i));
  const reported = mine.filter((i) => i.reporter === user && !isDone(s, i));
  const list = { assigned, due: dueSoon, recent, watching, reported }[tab];
  const ts = timesheetRows(s, user, week);
  const dayTotal = [0, 1, 2, 3, 4, 5, 6].map((d) => ts.reduce((t, r) => t + r.byDay[d], 0));
  const prefs = getPrefs(s, user);
  const notifs = s.notifs.filter((n) => n.to === user);
  const byProject = [...new Set<string>(list.map((i) => i.projectId))];
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar crumbs={['iMIS Work · Quản lý công việc', 'Việc của tôi']} title={`Việc của tôi — ${user}`} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Được giao, chưa xong" value={assigned.length} onClick={() => setTab('assigned')} active={tab === 'assigned'} sub={`${assigned.filter((i) => catOf(s, i) === 'doing').length} đang làm`} />
        <KpiBox label="Sắp đến hạn (7 ngày)" value={dueSoon.length} onClick={() => setTab('due')} active={tab === 'due'} tone={overdue.length ? 'bad' : 'neutral'} sub={overdue.length ? `${overdue.length} đã quá hạn` : 'Không có việc quá hạn'} />
        <KpiBox label="Đang theo dõi" value={watching.length} onClick={() => setTab('watching')} active={tab === 'watching'} sub="Issue của người khác" />
        <KpiBox label="Thông báo chưa đọc" value={notifs.filter((n) => !n.read).length} sub={`${notifs.length} thông báo`} />
        <KpiBox label="Giờ log tuần này" value={timesheetRows(s, user, mondayOf(today)).reduce((t, r) => t + r.total, 0)} tone="good" sub="Đã đổ vào Timesheet" />
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-3">
        <div className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
          <FolderTabs<MTab>
            tabs={[
              { key: 'assigned', label: `Được giao cho tôi (${assigned.length})`, icon: Inbox },
              { key: 'due', label: `Sắp đến hạn (${dueSoon.length})`, icon: CalendarClock },
              { key: 'recent', label: `Cập nhật gần đây (${recent.length})`, icon: Clock },
              { key: 'watching', label: `Đang theo dõi (${watching.length})`, icon: Star },
              { key: 'reported', label: `Tôi đã giao (${reported.length})`, icon: Filter },
            ]}
            value={tab}
            onChange={setTab}
          />
          <div className="max-h-[calc(100vh-330px)] overflow-auto" data-testid="my-list">
            {byProject.map((pid) => {
              const p = projectOf(s, pid);
              return (
                <div key={pid}>
                  <div className="px-3 py-1.5 bg-slate-50 border-y border-slate-200 text-[12px] font-semibold text-slate-600 flex items-center gap-2">
                    <button type="button" className="font-mono text-[#1f5fa8] hover:underline" onClick={() => (setCurProject(pid), onNavigate?.('Work · Dự án & Board'))}>
                      {p?.key}
                    </button>
                    {p?.name}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {list.filter((i) => i.projectId === pid).map((i) => (
                      <IssueRow key={i.id} issue={i} />
                    ))}
                  </div>
                </div>
              );
            })}
            {!list.length && <div className="px-3 py-10 text-center text-slate-400">Không có issue</div>}
          </div>
        </div>
        <div className="space-y-3">
          <Panel
            title="Timesheet từ log work"
            icon={Clock}
            noPad
            actions={
              <span className="flex items-center gap-1 text-[12px]">
                <button type="button" className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-slate-200" onClick={() => setWeek(addDays(week, -7))}>
                  <ChevronLeft size={14} />
                </button>
                Tuần {dmy(week)}
                <button type="button" className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-slate-200 disabled:opacity-30" disabled={week >= mondayOf(today)} onClick={() => setWeek(addDays(week, 7))}>
                  <ChevronRight size={14} />
                </button>
              </span>
            }
            footer="Mỗi lần log work trên issue tự cộng vào Timesheet theo dự án (dự án iMIS của project) — thay cột “Giờ Jira” đang đồng bộ từ Jira. Trạng thái duyệt vẫn theo quy trình Timesheet."
          >
            <div className="overflow-auto">
              <table className={erp.table} data-testid="my-ts">
                <thead>
                  <tr>
                    <th className={erp.th}>Dự án</th>
                    {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
                      <th key={d} className={`${erp.th} w-9`}>
                        {d}
                      </th>
                    ))}
                    <th className={erp.th}>Tổng</th>
                  </tr>
                </thead>
                <tbody>
                  <PagedRows rows={ts} render={(r) => (
                    <tr key={r.projectId} className={erp.tr}>
                      <td className={`${erp.td} text-[12px]`} title={r.issues.join(', ')}>
                        <b className="font-mono">{r.projectKey}</b>
                        {r.bizCode && <div className="text-[10.5px] text-slate-500">Dự án {r.bizCode}</div>}
                      </td>
                      {r.byDay.map((h, k) => (
                        <td key={k} className={`${erp.td} ${erp.num} ${h ? '' : 'text-slate-300'}`}>
                          {h || '·'}
                        </td>
                      ))}
                      <td className={`${erp.td} ${erp.num} font-bold`}>{r.total}</td>
                    </tr>
                  )} />
                  {ts.length > 0 && (
                    <tr className={erp.totalRow}>
                      <td className={erp.td}>Tổng ngày</td>
                      {dayTotal.map((h, k) => (
                        <td key={k} className={`${erp.td} ${erp.num} ${h > 8 ? 'text-rose-700' : ''}`}>
                          {h || ''}
                        </td>
                      ))}
                      <td className={`${erp.td} ${erp.num}`}>{dayTotal.reduce((a, b) => a + b, 0)}</td>
                    </tr>
                  )}
                  {!ts.length && (
                    <tr>
                      <td colSpan={9} className={`${erp.td} text-center text-slate-400 py-4`}>
                        Chưa log work tuần này
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Cài đặt nhận thông báo" icon={Bell} footer="Thông báo trong ứng dụng hiện ở chuông trên thanh iMIS Work. Email gộp: gửi 1 email tổng hợp mỗi 30 phút thay vì từng email.">
            <div className="space-y-1.5 text-[12.5px]" data-testid="my-prefs">
              {(
                [
                  ['assigned', 'Khi tôi được giao việc'],
                  ['mention', 'Khi bị nhắc tên (@) trong bình luận'],
                  ['watching', 'Khi issue tôi theo dõi thay đổi / có bình luận'],
                  ['status', 'Khi issue tôi giao hoặc theo dõi đổi trạng thái'],
                  ['email', 'Gửi kèm email'],
                  ['digest', 'Gộp email (tối đa 1 email / 30 phút)'],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={prefs[k]} disabled={k === 'digest' && !prefs.email} onChange={(e) => (workActions.savePrefs(user, { ...prefs, [k]: e.target.checked }), flash('Đã lưu cài đặt thông báo'))} />
                  {l}
                </label>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </ErpPage>
  );
};

// ==========================================================================
// So sánh với Jira hiện tại
// ==========================================================================
type Level = 'MVP' | 'GĐ2' | 'Sau GĐ2' | 'Chỉ iMIS';
interface CmpRow {
  code: string;
  group: string;
  feature: string;
  jira: string;
  imis: string;
  level: Level;
  proto: 'Có' | 'Một phần' | 'Chưa';
  where?: string; // màn để thử
  doc?: string; // mục trong tài liệu VTX-SX-HD-11
}
export const COMPARE: CmpRow[] = [
  { code: 'V41', group: 'Cấu hình công ty', doc: '4.1', feature: 'Tiếp nhận & tạo mới dự án', jira: 'Gửi đăng ký (tên, mã, Project Lead, nhân sự) ⇒ Jira Admin tạo tay', imis: 'Mã có hiệu lực ở Danh sách dự án tự sinh project; form Đăng ký tạo project cho project nội bộ', level: 'Chỉ iMIS', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V42', group: 'Cấu hình công ty', doc: '4.2', feature: 'Quy chuẩn đặt tên & Project key', jira: 'Admin đặt tay [KH].[DA].[SX/KD].[BH]; key Jira buộc bắt đầu bằng chữ', imis: 'Tự đặt theo mã; key = các mã viết liền (VD 0226882)', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V51', group: 'Cấu hình công ty', doc: '5.1', feature: 'Issue type Epic, Story, Task, Sub-Task, Bug, Sub-Bug', jira: 'Có (Sub-Bug là issue type tự thêm)', imis: 'Có sẵn đủ 6 loại', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V52', group: 'Cấu hình công ty', doc: '5.2', feature: 'Workflow EDS_Simple_WF (Task, Sub-Task)', jira: 'Open → In Progress → Resolved → Closed; Reject / Reopen từ mọi bước', imis: 'Giống hệt, kèm người thực hiện Reporter / Assignee', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V53', group: 'Cấu hình công ty', doc: '5.3', feature: 'Workflow EDS_BUG_4DTUP_WF (Story, Epic, Bug, Sub-Bug)', jira: '11 trạng thái: testing → UAT → production; người thực hiện PM, Dev, QC, BA, DevOps', imis: 'Giống hệt; chức danh trong project quyết định ai chuyển bước; giao QC / BA / DevOps khi chuyển', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V54', group: 'Cấu hình công ty', doc: '5.3.3', feature: 'Bug: Defect type, Severity, mẫu mô tả, liên kết "is contained in"', jira: 'Trường tuỳ chỉnh + màn tạo issue', imis: 'Có; Defect type quyết định bước được Close; bắt buộc liên kết Story / Task', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V55', group: 'Cấu hình công ty', doc: '5.3.3', feature: 'Resolve: Bug Owner + Cause Category; Reopen: lý do + số lần reopen', jira: 'Màn chuyển bước + trường đếm (cần script / app)', imis: 'Có sẵn trên màn chuyển bước; đếm và lưu từng lý do reopen', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V56', group: 'Cấu hình công ty', doc: '5.2.3', feature: 'Trường bắt buộc theo loại issue, Configure Fields', jira: 'Field configuration + Configure Fields', imis: 'Task / Bug bắt buộc đúng danh sách (*); ẩn / hiện trường không bắt buộc', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'V57', group: 'Cấu hình công ty', doc: '—', feature: 'Báo cáo chất lượng bug (nguyên nhân, Bug Owner, reopen)', jira: 'Tự dựng filter / dashboard', imis: 'Có sẵn ở tab Báo cáo của project', level: 'Chỉ iMIS', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'T01', group: 'Timesheet (Tempo)', doc: '5.4.4', feature: 'Log work → Submit → PM / Team Lead Approve / Reject', jira: 'App Tempo Timesheets (trả phí theo người)', imis: 'Có sẵn, không cần app', level: 'MVP', proto: 'Có', where: 'Work · Timesheet' },
  { code: 'T02', group: 'Timesheet (Tempo)', doc: '5.4.1', feature: 'Hạn nộp W+1, kỳ cuối tháng N+1, hạn duyệt, khoá tháng', jira: 'Cấu hình Period trong Tempo + nhắc tay', imis: 'Tự tính hạn, đánh dấu nộp muộn, tự khoá tháng', level: 'MVP', proto: 'Có', where: 'Work · Timesheet' },
  { code: 'T03', group: 'Timesheet (Tempo)', doc: '5.4.1', feature: 'Giờ log không thấp hơn chấm công vân tay', jira: 'Đối chiếu tay', imis: 'So tự động từng ngày, chặn Submit nếu thiếu', level: 'Chỉ iMIS', proto: 'Có', where: 'Work · Timesheet' },
  { code: 'T04', group: 'Timesheet (Tempo)', doc: '5.4.2–5.4.3', feature: 'Team (Tracking), phân quyền, mở khoá kỳ', jira: 'Tempo Teams, Period Unlock', imis: 'Team Tracking mặc định, Team Lead duyệt, System Admin mở khoá có thời hạn', level: 'MVP', proto: 'Có', where: 'Work · Timesheet' },
  { code: 'T05', group: 'Timesheet (Tempo)', doc: '—', feature: 'Gantt (đang dùng BigGantt)', jira: 'App BigGantt (trả phí)', imis: 'Tab Gantt theo Start / Due Date, nhóm epic, dải sprint', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B11', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Nhiều board / 1 project (Scrum + Kanban)', jira: '28 board: 23 Kanban, 5 Scrum; project S23NBSNDIMIS có cả board Scrum và Kanban', imis: 'Board là đối tượng riêng, 1 project nhiều board, board gộp nhiều project', level: 'MVP', proto: 'Có', where: 'Work · Board' },
  { code: 'B12', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Cột gộp trạng thái, Min / Max, ràng buộc không tính sub-task', jira: 'Configure board › Columns, Column Constraint "Issue Count, excluding sub-tasks"', imis: 'Cấu hình board › Cột: gán trạng thái, Min / Max, chọn ràng buộc', level: 'MVP', proto: 'Có', where: 'Work · Board' },
  { code: 'B13', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Swimlane theo Story / ưu tiên (Expedite)', jira: 'Stories (parentChild) cho Scrum; Custom "Expedite: priority = Highest" cho Kanban', imis: 'Story, người nhận, Epic, ưu tiên tuỳ chỉnh', level: 'MVP', proto: 'Có', where: 'Work · Board' },
  { code: 'B14', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Quick filter theo người, nhóm DEV / QC / BA, loại, release, Epic, quá hạn', jira: 'Hơn 30 quick filter viết bằng JQL trên Sprint board 1-week', imis: 'Quick filter chọn điều kiện, kèm câu JQL tương đương; bật nhiều cái = AND', level: 'MVP', proto: 'Có', where: 'Work · Board' },
  { code: 'B15', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Màu thẻ, Days in column, gắn cờ (Flagged)', jira: 'Card colors theo Assignee; Days in column; Flagged', imis: 'Có cả 3', level: 'MVP', proto: 'Có', where: 'Work · Board' },
  { code: 'B16', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Kanban: ẩn việc xong 1–2 tuần, chỉ version chưa phát hành, Kanban backlog', jira: 'Hide completed issues, Sub-filter unreleasedVersions(), cột Backlog', imis: 'Có; Kanban backlog tách "Đã chọn lên board" và "Backlog"', level: 'MVP', proto: 'Có', where: 'Work · Backlog' },
  { code: 'B17', group: 'Board (Jira công ty)', doc: 'Board', feature: 'Sprint 1 tuần lên lịch trước (S14–S17), tên kèm ngày', jira: 'Tạo tay từng sprint', imis: 'Lên lịch nhiều sprint 1 lần; sửa / xoá sprint; chọn nhiều issue chuyển sprint; bảng Version / Epic', level: 'MVP', proto: 'Có', where: 'Work · Backlog' },
  { code: 'A02', group: 'Nền tảng', feature: 'Đăng nhập, người dùng', jira: 'Tài khoản Atlassian riêng, trả phí theo người', imis: 'Dùng tài khoản iMIS / Microsoft 365', level: 'MVP', proto: 'Có', where: 'Đăng nhập iMIS' },
  { code: 'A03', group: 'Nền tảng', feature: 'Phân quyền', jira: 'Vai trò theo project', imis: 'Project Admin / Thành viên / Chỉ xem + chức danh PM, Dev, QC, BA, DevOps', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'A04', group: 'Nền tảng', feature: 'Danh mục loại issue, ưu tiên, nhãn, kết quả xử lý', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Tìm kiếm issue' },
  { code: 'A05', group: 'Nền tảng', feature: 'Nhật ký hệ thống', jira: 'Có (gói Premium)', imis: 'Có, theo project', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B01', group: 'Project', feature: 'Tạo, sửa, lưu trữ project', jira: 'Có', imis: 'Có, chọn Scrum hoặc Kanban', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B02', group: 'Project', feature: 'Thành viên & vai trò', jira: 'Thêm tay', imis: 'Lấy từ danh sách nhân sự iMIS', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B03', group: 'Project', feature: 'Component, Version', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B04', group: 'Project', feature: 'Tạo project từ dự án', jira: 'Phải đẩy tay từ iMIS sang Jira', imis: 'Tự tạo khi dự án được cấp mã', level: 'Chỉ iMIS', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'B05', group: 'Project', feature: 'Mẫu project', jira: 'Có', imis: 'Có', level: 'Sau GĐ2', proto: 'Một phần' },
  { code: 'C01', group: 'Issue', feature: 'Loại issue, mã KEY-123', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'C03', group: 'Issue', feature: 'Trường chuẩn của issue', jira: 'Có', imis: 'Người giao, người nhận, ưu tiên, hạn, ước lượng, nhãn, sprint, epic, component, version', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'C04', group: 'Issue', feature: 'Epic – Story – Sub-task, liên kết', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'C05', group: 'Issue', feature: 'Bình luận, @nhắc tên', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Việc của tôi' },
  { code: 'C06', group: 'Issue', feature: 'File đính kèm, dán ảnh', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'C07', group: 'Issue', feature: 'Lịch sử thay đổi, người theo dõi', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'C09', group: 'Issue', feature: 'Sửa hàng loạt, nhân bản', jira: 'Có', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'D01', group: 'Workflow', feature: 'Trạng thái, bước chuyển, điều kiện', jira: 'Có', imis: 'Có, cấu hình dạng bảng; workflow riêng cho Bug', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'D04', group: 'Workflow', feature: 'Trình soạn workflow dạng sơ đồ', jira: 'Có', imis: 'Có', level: 'Sau GĐ2', proto: 'Một phần' },
  { code: 'E01', group: 'Bảng & Agile', feature: 'Kanban kéo thả, swimlane, WIP', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'E03', group: 'Bảng & Agile', feature: 'Backlog, sprint, story point', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'E06', group: 'Bảng & Agile', feature: 'Cập nhật tức thời', jira: 'Có', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'F01', group: 'Tìm kiếm', feature: 'Tìm nhanh, bộ lọc nâng cao', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Tìm kiếm issue' },
  { code: 'F03', group: 'Tìm kiếm', feature: 'Lưu bộ lọc, xuất Excel', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Tìm kiếm issue' },
  { code: 'F05', group: 'Tìm kiếm', feature: 'Truy vấn JQL', jira: 'Có', imis: 'Bản rút gọn', level: 'GĐ2', proto: 'Chưa' },
  { code: 'G01', group: 'Báo cáo', feature: 'Việc của tôi, biểu đồ cơ bản', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Việc của tôi' },
  { code: 'G03', group: 'Báo cáo', feature: 'Burndown, velocity', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Dự án & Board' },
  { code: 'G04', group: 'Báo cáo', feature: 'Khối lượng theo người, theo khối', jira: 'Theo người, không có khối', imis: 'Có cả khối', level: 'GĐ2', proto: 'Một phần', where: 'Work · Dự án & Board' },
  { code: 'G05', group: 'Báo cáo', feature: 'Tiến độ issue so với kế hoạch dự án', jira: 'Không', imis: 'Có', level: 'Chỉ iMIS', proto: 'Chưa' },
  { code: 'G06', group: 'Báo cáo', feature: 'Dashboard tuỳ biến', jira: 'Có', imis: 'Có', level: 'Sau GĐ2', proto: 'Chưa' },
  { code: 'H01', group: 'Thông báo', feature: 'Trong ứng dụng, email, cài đặt nhận', jira: 'Có', imis: 'Có', level: 'MVP', proto: 'Có', where: 'Work · Việc của tôi' },
  { code: 'H04', group: 'Thông báo', feature: 'Microsoft Teams', jira: 'App cài thêm', imis: 'Có', level: 'Sau GĐ2', proto: 'Chưa' },
  { code: 'I01', group: 'Tích hợp', feature: 'Log work đổ vào Timesheet', jira: 'Không, phải nhập 2 nơi', imis: 'Tự đổ vào Timesheet', level: 'Chỉ iMIS', proto: 'Có', where: 'Work · Việc của tôi' },
  { code: 'I02', group: 'Tích hợp', feature: 'Giờ công đổ sang chi phí dự án', jira: 'Không', imis: 'Có', level: 'Chỉ iMIS', proto: 'Chưa' },
  { code: 'J01', group: 'Nâng cao', feature: 'Trường tuỳ chỉnh, cấu hình màn', jira: 'Có', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'J03', group: 'Nâng cao', feature: 'Quy tắc tự động', jira: 'Có (giới hạn số lần chạy)', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'J05', group: 'Nâng cao', feature: 'Tích hợp Bitbucket', jira: 'Có', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'J06', group: 'Nâng cao', feature: 'Chuyển dữ liệu từ Jira cũ', jira: '—', imis: 'Có', level: 'GĐ2', proto: 'Chưa' },
  { code: 'K01', group: 'Nâng cao', feature: 'AI tóm tắt, gợi ý sub-task, phát hiện trùng', jira: 'Atlassian Intelligence (trả thêm)', imis: 'Có', level: 'Sau GĐ2', proto: 'Chưa' },
];
const LEVEL_CLS: Record<Level, string> = {
  MVP: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  GĐ2: 'bg-amber-50 text-amber-800 border-amber-300',
  'Sau GĐ2': 'bg-slate-100 text-slate-600 border-slate-300',
  'Chỉ iMIS': 'bg-sky-50 text-sky-800 border-sky-300',
};
const PROTO_CLS = { Có: 'text-emerald-700', 'Một phần': 'text-amber-700', Chưa: 'text-slate-400' };
export const COMPARE_DOC = 'https://claude.ai/artifact/Erq9TtsEsqmP9BmGetEgL8';

export const WorkComparePage: React.FC<{ onNavigate?: (p: string) => void }> = ({ onNavigate }) => {
  const [lv, setLv] = useState<Level | ''>('');
  const [grp, setGrp] = useState('');
  const groups = [...new Set(COMPARE.map((r) => r.group))];
  const rows = COMPARE.filter((r) => (!lv || r.level === lv) && (!grp || r.group === grp));
  const cnt = (l: Level) => COMPARE.filter((r) => r.level === l).length;
  return (
    <ErpPage>
      <WorkToolbar onNavigate={onNavigate} />
      <ErpTitleBar
        crumbs={['iMIS Work · Quản lý công việc', 'So sánh với Jira']}
        title={
          <>
            <GitCompare size={17} className="text-[#1f5fa8]" /> So sánh Jira hiện tại và iMIS Work
          </>
        }
        actions={
          <a href={COMPARE_DOC} target="_blank" rel="noreferrer" className="inline-flex items-center h-8 px-3 rounded-[3px] border border-slate-300 bg-white text-[12px] font-semibold text-[#1f5fa8] hover:bg-slate-50">
            Mở tài liệu so sánh đầy đủ
          </a>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Tính năng so sánh" value={COMPARE.length} sub="VTX-SX-HD-11 + Master plan" onClick={() => setLv('')} active={!lv} />
        <KpiBox label="Có ở MVP" value={cnt('MVP')} tone="good" onClick={() => setLv('MVP')} active={lv === 'MVP'} sub="Bằng Jira ngay bản đầu" />
        <KpiBox label="Chỉ iMIS có" value={cnt('Chỉ iMIS')} onClick={() => setLv('Chỉ iMIS')} active={lv === 'Chỉ iMIS'} sub="Jira không có / phải mua thêm" />
        <KpiBox label="Làm ở giai đoạn 2" value={cnt('GĐ2')} tone="bad" onClick={() => setLv('GĐ2')} active={lv === 'GĐ2'} sub="MVP còn thua Jira" />
        <KpiBox label="Đã có trên prototype" value={COMPARE.filter((r) => r.proto === 'Có').length} sub={`${COMPARE.filter((r) => r.proto === 'Một phần').length} có một phần`} tone="good" />
      </div>
      <Panel
        title={`Bảng so sánh (${rows.length})`}
        icon={GitCompare}
        noPad
        actions={
          <select value={grp} onChange={(e) => setGrp(e.target.value)} className={`${erp.input} h-7 cursor-pointer`}>
            <option value="">Mọi phân hệ</option>
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        }
        footer="Jira hiện tại: Jira Software Data Center + Tempo Timesheets + BigGantt, cấu hình theo tài liệu VTX-SX-HD-11 v1.0 (cột Mục TL = mục trong tài liệu). Các dòng mã A–K theo Master plan iMIS Work."
      >
        <div className="overflow-auto">
          <table className={erp.table} data-testid="cmp-table">
            <thead>
              <tr>
                {['Mã', 'Phân hệ', 'Mục TL', 'Tính năng', 'Jira hiện tại', 'iMIS Work', 'Mức đáp ứng', 'Prototype', 'Thử ở màn'].map((h) => (
                  <th key={h} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r) => (
                <tr key={r.code} className={erp.tr}>
                  <td className={`${erp.td} font-mono text-slate-500`}>{r.code}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{r.group}</td>
                  <td className={`${erp.td} text-slate-500 whitespace-nowrap`}>{r.doc || ''}</td>
                  <td className={`${erp.td} font-semibold min-w-[200px]`}>{r.feature}</td>
                  <td className={`${erp.td} min-w-[180px] text-slate-600`}>{r.jira}</td>
                  <td className={`${erp.td} min-w-[220px]`}>{r.imis}</td>
                  <td className={erp.td}>
                    <Tag cls={LEVEL_CLS[r.level]}>{r.level}</Tag>
                  </td>
                  <td className={`${erp.td} font-semibold whitespace-nowrap ${PROTO_CLS[r.proto]}`}>{r.proto}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {r.where?.startsWith('Work ·') ? (
                      <button type="button" className="text-[#1f5fa8] hover:underline text-[12px]" onClick={() => onNavigate?.(r.where!)}>
                        {r.where.replace('Work · ', '')}
                      </button>
                    ) : (
                      <span className="text-slate-500 text-[12px]">{r.where || ''}</span>
                    )}
                  </td>
                </tr>
              )} />
            </tbody>
          </table>
        </div>
      </Panel>
    </ErpPage>
  );
};

export type { IssueType, Priority };
