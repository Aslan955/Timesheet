/**
 * iMIS Work — Gantt (thay BigGantt): issue theo Start Date → Due Date, nhóm theo Epic, dải sprint, đường hôm nay,
 * màu theo nhóm trạng thái, quá hạn tô đỏ; bấm thanh để mở issue. Issue thiếu ngày liệt kê riêng để bổ sung.
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Segmented, erp } from '../erp/Erp';
import { Issue, WProject, addDays, catOf, daysBetween, dmy, isDone, isSub, mondayOf, openIssue, subtasksOf, todayIso, useWork } from '../../work/workStore';
import { Avatar, TypeIcon } from './workUi';

type Zoom = 'week' | 'month';
const BAR: Record<string, string> = { todo: 'bg-slate-400', doing: 'bg-[#2684ff]', done: 'bg-[#36b37e]' };

export const GanttView: React.FC<{ p: WProject }> = ({ p }) => {
  const s = useWork();
  const today = todayIso();
  const [zoom, setZoom] = useState<Zoom>('week');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [onlyOpen, setOnlyOpen] = useState(false);
  const all = s.issues.filter((i) => i.projectId === p.id && !i.archived && !isSub(i.type) && (!onlyOpen || !isDone(s, i)));
  const dated = all.filter((i) => i.startDate || i.due);
  const undated = all.filter((i) => !i.startDate && !i.due && i.type !== 'Epic');
  const startOf = (i: Issue) => i.startDate || i.due;
  const endOf = (i: Issue) => (i.due && i.due >= (i.startDate || i.due) ? i.due : i.startDate);
  const range = useMemo(() => {
    const ds = [...dated.flatMap((i) => [startOf(i), endOf(i)]), today].filter(Boolean).sort();
    const a = mondayOf(addDays(ds[0] || today, -7));
    const b = addDays(mondayOf(ds[ds.length - 1] || today), 13);
    return { a, b, days: daysBetween(a, b) + 1 };
  }, [dated, today]);
  const dayW = zoom === 'week' ? 18 : 6;
  const width = range.days * dayW;
  const x = (d: string) => daysBetween(range.a, d) * dayW;
  const epics = all.filter((i) => i.type === 'Epic');
  const groups: { epic?: Issue; items: Issue[] }[] = [
    ...epics.map((e) => ({ epic: e, items: dated.filter((i) => i.epicId === e.id && i.type !== 'Epic') })),
    { items: dated.filter((i) => i.type !== 'Epic' && !i.epicId) },
  ].filter((g) => g.epic || g.items.length);
  const weeks = Array.from({ length: Math.ceil(range.days / 7) }, (_, k) => addDays(range.a, k * 7));
  const sprints = s.sprints.filter((x2) => x2.projectId === p.id && x2.start && x2.end);
  const progressOf = (i: Issue) => {
    if (isDone(s, i)) return 100;
    const subs = subtasksOf(s, i);
    if (subs.length) return Math.round((100 * subs.filter((z) => isDone(s, z)).length) / subs.length);
    if (i.type === 'Epic') {
      const kids = all.filter((z) => z.epicId === i.id);
      return kids.length ? Math.round((100 * kids.filter((z) => isDone(s, z)).length) / kids.length) : 0;
    }
    return i.progress ?? (catOf(s, i) === 'doing' ? 30 : 0);
  };
  const Row: React.FC<{ i: Issue; epic?: boolean }> = ({ i, epic }) => {
    const a = startOf(i);
    const b = endOf(i);
    const late = !isDone(s, i) && i.due && i.due < today;
    const pr = progressOf(i);
    return (
      <div className={`flex border-b border-slate-100 hover:bg-[#f4f8ff] ${epic ? 'bg-violet-50/40' : ''}`} data-testid={`gantt-${i.key}`}>
        <div className="w-[340px] shrink-0 flex items-center gap-1.5 px-2 py-1 text-[12px] border-r border-slate-200 sticky left-0 bg-inherit z-[1]" style={{ background: 'inherit' }}>
          {epic ? (
            <button type="button" onClick={() => setFold((f) => ({ ...f, [i.id]: !f[i.id] }))} className="text-slate-500">
              {fold[i.id] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          ) : (
            <span className="w-[13px]" />
          )}
          <TypeIcon type={i.type} size={14} />
          <button type="button" className="font-mono text-[#1f5fa8] hover:underline" onClick={() => openIssue(i.id)}>
            {i.key}
          </button>
          <span className={`truncate flex-1 ${epic ? 'font-semibold' : ''}`} title={i.summary}>
            {i.summary}
          </span>
          <Avatar name={i.assignee} size={18} />
        </div>
        <div className="relative h-7" style={{ width }}>
          {a && b && (
            <button
              type="button"
              onClick={() => openIssue(i.id)}
              title={`${i.key} · ${dmy(a)} → ${dmy(b)} · ${pr}%${late ? ' · QUÁ HẠN' : ''}`}
              className={`absolute top-1.5 h-4 rounded-[3px] overflow-hidden ${epic ? 'bg-violet-300' : late ? 'bg-rose-300' : 'bg-slate-300'} ${late ? 'ring-1 ring-rose-500' : ''}`}
              style={{ left: x(a), width: Math.max(dayW, (daysBetween(a, b) + 1) * dayW) }}
            >
              <span className={`block h-full ${epic ? 'bg-violet-600' : late ? 'bg-rose-600' : BAR[catOf(s, i)]}`} style={{ width: `${pr}%` }} />
            </button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-2" data-testid="gantt">
      <div className="flex flex-wrap items-center gap-3 text-[12px]">
        <Segmented<Zoom> options={[{ key: 'week', label: 'Theo tuần' }, { key: 'month', label: 'Theo tháng' }]} value={zoom} onChange={setZoom} />
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Chỉ issue chưa xong
        </label>
        <span className="flex items-center gap-3 text-slate-500 ml-auto">
          <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm bg-[#2684ff]" /> đang làm</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm bg-[#36b37e]" /> xong</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm bg-rose-600" /> quá hạn</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm bg-violet-600" /> epic</span>
          Phần đậm = % tiến độ
        </span>
      </div>
      <div className="bg-white border border-slate-300 rounded-[4px] overflow-auto max-h-[calc(100vh-330px)]">
        <div style={{ width: 340 + width }} className="relative">
          {/* Thước thời gian */}
          <div className="flex sticky top-0 z-[2] bg-[#f4f5f7] border-b border-slate-300">
            <div className="w-[340px] shrink-0 px-2 py-1 text-[11.5px] font-bold text-slate-600 border-r border-slate-200 sticky left-0 bg-[#f4f5f7]">Issue (Start Date → Due Date)</div>
            <div className="relative" style={{ width, height: sprints.length ? 40 : 24 }}>
              {weeks.map((w) => (
                <div key={w} className="absolute top-0 h-6 border-l border-slate-300 text-[10.5px] text-slate-500 pl-1 whitespace-nowrap" style={{ left: x(w), width: 7 * dayW }}>
                  {zoom === 'week' || w.slice(8, 10) <= '07' ? dmy(w).slice(0, 5) : ''}
                </div>
              ))}
              {sprints.map((sp) => (
                <div key={sp.id} className={`absolute top-6 h-3.5 rounded-sm text-[9.5px] px-1 truncate ${sp.state === 'active' ? 'bg-[#deebff] text-[#0747a6]' : 'bg-slate-200 text-slate-600'}`} style={{ left: x(sp.start), width: (daysBetween(sp.start, sp.end) + 1) * dayW }} title={`${sp.name} ${dmy(sp.start)}–${dmy(sp.end)}`}>
                  {sp.name.replace(`${p.key} `, '')}
                </div>
              ))}
            </div>
          </div>
          {/* Đường hôm nay */}
          <div className="absolute top-0 bottom-0 border-l-2 border-amber-400 z-[1] pointer-events-none" style={{ left: 340 + x(today) + dayW / 2 }} title="Hôm nay" />
          {groups.map((g, k) => (
            <React.Fragment key={g.epic?.id || `none-${k}`}>
              {g.epic ? <Row i={g.epic} epic /> : <div className="px-2 py-1 text-[11.5px] font-semibold text-slate-500 bg-slate-50 border-b border-slate-200 sticky left-0">Không thuộc epic</div>}
              {!(g.epic && fold[g.epic.id]) && g.items.map((i) => <Row key={i.id} i={i} />)}
            </React.Fragment>
          ))}
          {!groups.length && <div className="p-6 text-center text-slate-400">Chưa có issue có Start Date / Due Date</div>}
        </div>
      </div>
      {undated.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-[4px] px-3 py-2 text-[12px] text-amber-900">
          <b>{undated.length} issue chưa có Start Date / Due Date</b> nên không lên Gantt:{' '}
          {undated.slice(0, 12).map((i) => (
            <button key={i.id} type="button" className="font-mono text-[#1f5fa8] hover:underline mr-2" onClick={() => openIssue(i.id)}>
              {i.key}
            </button>
          ))}
          {undated.length > 12 ? '…' : ''}
        </div>
      )}
      <p className={`text-[11.5px] text-slate-500 ${erp.num ? '' : ''}`}>Thay BigGantt: dựa trên Start Date / Due Date của issue; % tiến độ lấy từ sub-task đã xong, issue trong epic hoặc % tiến độ khi log work.</p>
    </div>
  );
};
